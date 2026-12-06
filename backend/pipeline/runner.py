"""Per-clip background pipeline: transcode -> Mirelo -> judge -> coach -> done."""
from __future__ import annotations

import asyncio
import json
import os
import re
import shutil
import time
import traceback
from pathlib import Path

from sqlmodel import Session, select

from ..config import DEMO_DIR, MEDIA_DIR, mirelo_configured, settings
from ..database import engine
from ..judge import score_audio
from ..models import Clip, Game, Player, Round, SkillProfile
from . import transcode
from .coach import coach_clip
from .mirelo import generate_sfx
from .video_judge import score_video

_sem = asyncio.Semaphore(settings.max_parallel_jobs)
_tasks: dict[str, asyncio.Task] = {}


def clip_dir(game_id: str, clip_id: str) -> Path:
    return MEDIA_DIR / game_id / clip_id


def media_url(game_id: str, clip_id: str, filename: str) -> str:
    return f"/media/{game_id}/{clip_id}/{filename}"


def start_clip_job(clip_id: str) -> None:
    if clip_id in _tasks and not _tasks[clip_id].done():
        return
    task = asyncio.create_task(_process(clip_id))
    _tasks[clip_id] = task
    task.add_done_callback(lambda _t: _tasks.pop(clip_id, None))


def recover_interrupted() -> None:
    """On boot, fail clips left mid-flight by a previous server process."""
    with Session(engine) as session:
        stuck = session.exec(select(Clip).where(Clip.status == "processing")).all()
        for clip in stuck:
            clip.status = "failed"
            clip.error = "Server restarted while processing"
            session.add(clip)
        session.commit()


def _slug(text: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-")


def _demo_audio(family: str) -> Path:
    sfx_dir = DEMO_DIR / "sfx"
    sfx_dir.mkdir(parents=True, exist_ok=True)
    path = sfx_dir / f"{family}.wav"
    if not path.exists():
        path = sfx_dir / "default.wav"
    if not path.exists():
        transcode.make_demo_sound(path, family)
    return path


def _weak_families(session: Session, player_id: str) -> list[str]:
    rows = session.exec(
        select(SkillProfile).where(
            SkillProfile.player_id == player_id, SkillProfile.attempts >= 2
        )
    ).all()
    rows = sorted(rows, key=lambda r: r.ema_score)
    return [r.family for r in rows if r.ema_score < 45][:3]


def _update_round_status(session: Session, round_id: str) -> None:
    clips = session.exec(select(Clip).where(Clip.round_id == round_id)).all()
    round_row = session.get(Round, round_id)
    if round_row and clips and all(c.status in ("done", "failed") for c in clips):
        if round_row.status not in ("voting", "done"):
            round_row.status = "reveal"
            session.add(round_row)


async def _process(clip_id: str) -> None:
    async with _sem:
        with Session(engine) as session:
            clip = session.get(Clip, clip_id)
            if not clip:
                return
            round_row = session.get(Round, clip.round_id)
            game = session.get(Game, round_row.game_id) if round_row else None
            player = session.get(Player, clip.player_id)
            if not round_row or not game or not player:
                clip.status = "failed"
                clip.error = "Missing game data"
                session.add(clip)
                session.commit()
                return
            game_id, round_id = game.id, round_row.id
            prompt, family = clip.prompt, clip.prompt_family
            player_name, player_id = player.name, player.id
            weak = _weak_families(session, player_id)

        work = clip_dir(game_id, clip_id)
        work.mkdir(parents=True, exist_ok=True)
        raw = work / "raw.webm"
        video = work / "clip.mp4"
        frames_dir = work / "frames"
        audio = work / "audio.wav"
        replay = work / "replay.mp4"
        frames_dir.mkdir(exist_ok=True)

        error_note = ""
        sound_source = "demo"
        t_start = time.perf_counter()
        timings: dict[str, float] = {}
        vision_on = bool(settings.anthropic_api_key) or os.getenv(
            "COACH_VISION", "off"
        ).lower() in ("1", "on", "true", "auto")
        try:
            # 1. Normalize the browser recording (video only)
            t0 = time.perf_counter()
            await asyncio.to_thread(transcode.to_mp4, raw, video)
            timings["transcode"] = time.perf_counter() - t0

            # The optional video judge watches the silent clip itself. Start it now
            # so it overlaps with Mirelo's generation.
            video_task: asyncio.Task | None = None
            if settings.judge_vision == "manus":
                video_task = asyncio.create_task(score_video(video, prompt))

            # Frames are only needed for a vision-capable coach. Extract them while
            # Mirelo is generating instead of blocking the critical path.
            frames_task: asyncio.Task | None = None
            if vision_on:
                frames_task = asyncio.create_task(
                    asyncio.to_thread(transcode.extract_frames, video, frames_dir)
                )

            # 2. Generate the sound
            t0 = time.perf_counter()
            if not settings.demo_mode and mirelo_configured():
                try:
                    result = await generate_sfx(video)
                    audio.write_bytes(result["audio_bytes"])
                    sound_source = "mirelo"
                except Exception as exc:
                    error_note = f"Mirelo fallback: {exc}"[:400]
                    sound_source = "fallback"
            if sound_source == "demo":
                prebaked = DEMO_DIR / "prebaked" / f"{_slug(prompt)}.wav"
                if settings.prebaked_sfx and prebaked.exists():
                    shutil.copyfile(prebaked, audio)
                    sound_source = "mirelo"
                else:
                    shutil.copyfile(_demo_audio(family), audio)
            elif sound_source == "fallback":
                shutil.copyfile(_demo_audio(family), audio)
            timings["sound"] = time.perf_counter() - t0

            # 3+4. Mux and judge in parallel; they both only need the audio file.
            t0 = time.perf_counter()
            verdict, _ = await asyncio.gather(
                asyncio.to_thread(score_audio, str(audio), prompt, clip_id),
                asyncio.to_thread(transcode.mux, video, audio, replay),
            )
            timings["mux+clap"] = time.perf_counter() - t0

            t0 = time.perf_counter()
            frames = await frames_task if frames_task else []
            timings["frames_wait"] = time.perf_counter() - t0

            t0 = time.perf_counter()
            vision = await video_task if video_task else None
            timings["vision_wait"] = time.perf_counter() - t0

            sound_score = int(verdict.get("score", 50))
            vision_score = vision.get("score") if vision else None
            final_score = sound_score
            if vision_score is not None:
                weight = min(1.0, max(0.0, settings.vision_weight))
                final_score = int(round((1 - weight) * sound_score + weight * vision_score))
                final_score = max(0, min(100, final_score))

            # 6. Coach tip
            t0 = time.perf_counter()
            tip = await coach_clip(
                prompt=prompt,
                heard=verdict.get("heard_label", ""),
                score=final_score,
                top3=verdict.get("top3", []),
                weak_families=weak,
                frames=frames,
                seed=len(player_name),
            )
            timings["coach"] = time.perf_counter() - t0
            timings["total"] = time.perf_counter() - t_start
            print(
                f"[pipeline] {clip_id[:8]} " + " ".join(f"{k}={v:.2f}s" for k, v in timings.items()),
                flush=True,
            )

            with Session(engine) as session:
                clip = session.get(Clip, clip_id)
                if not clip:
                    return
                clip.status = "done"
                clip.video_path = f"{game_id}/{clip_id}/clip.mp4"
                clip.audio_path = f"{game_id}/{clip_id}/audio.wav"
                clip.replay_path = f"{game_id}/{clip_id}/replay.mp4"
                clip.score = final_score
                clip.sound_score = sound_score
                clip.vision_score = vision_score
                clip.vision_note = vision.get("note", "") if vision else ""
                clip.heard_label = verdict.get("heard_label", "")
                clip.coach_tip = tip.get("tip", "")
                clip.coach_focus = tip.get("focus", "")
                clip.top3_json = json.dumps(verdict.get("top3", []))
                clip.sound_source = sound_source
                clip.error = error_note
                session.add(clip)

                player = session.get(Player, clip.player_id)
                if player:
                    player.total_score += clip.score or 0
                    session.add(player)

                profile = session.exec(
                    select(SkillProfile).where(
                        SkillProfile.player_id == clip.player_id,
                        SkillProfile.family == family,
                    )
                ).first()
                if profile:
                    profile.ema_score = 0.7 * profile.ema_score + 0.3 * clip.score
                    profile.attempts += 1
                else:
                    profile = SkillProfile(
                        id=f"{clip.player_id}:{family}",
                        player_id=clip.player_id,
                        family=family,
                        ema_score=0.7 * 50 + 0.3 * clip.score,
                        attempts=1,
                    )
                session.add(profile)
                session.commit()
                _update_round_status(session, round_id)
                session.commit()

        except Exception as exc:
            traceback.print_exc()
            with Session(engine) as session:
                clip = session.get(Clip, clip_id)
                if clip:
                    clip.status = "failed"
                    clip.error = str(exc)[:500]
                    session.add(clip)
                    session.commit()
                _update_round_status(session, round_id)
                session.commit()
