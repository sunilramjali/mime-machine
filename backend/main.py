"""Mime Machine API."""
from __future__ import annotations

import asyncio
import json
import secrets
import threading
import uuid
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from sqlmodel import Session, select

from .agents.director import assign_round
from .config import (
    MEDIA_DIR,
    clear_mirelo_key,
    mirelo_configured,
    mirelo_key,
    set_mirelo_key,
    settings,
)
from .database import engine, init_db
from .decks import THEMES, all_prompts
from .judge import clap, label_for_score
from .models import Clip, Game, Player, Round, SkillProfile, Vote
from .pipeline import runner, transcode
from .pipeline.mirelo import MireloError, account_info
from .schemas import GameCreate, JoinBody, MireloKeyBody, RoomCreate, VoteCreate

MEDIA_DIR.mkdir(parents=True, exist_ok=True)
ROOM_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"


def _load_clap() -> None:
    try:
        clap.load()
        clap.embed_texts([p.prompt for p in all_prompts()])
        print("[clap] model ready")
    except Exception as exc:  # pragma: no cover - environment dependent
        print(f"[clap] failed to load: {exc}")


@asynccontextmanager
async def lifespan(app: FastAPI):
    init_db()
    runner.recover_interrupted()
    threading.Thread(target=_load_clap, daemon=True).start()
    yield


app = FastAPI(title="Mime Machine", lifespan=lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)
app.mount("/media", StaticFiles(directory=str(MEDIA_DIR)), name="media")


# ---------------------------------------------------------------- helpers
def _get_game(session: Session, game_id: str) -> Game:
    game = session.get(Game, game_id)
    if not game:
        raise HTTPException(404, "Game not found")
    return game


def _players(session: Session, game_id: str) -> list[Player]:
    return list(
        session.exec(select(Player).where(Player.game_id == game_id).order_by(Player.seat)).all()
    )


def _new_room_code(session: Session) -> str:
    for _ in range(25):
        code = "".join(secrets.choice(ROOM_ALPHABET) for _ in range(6))
        if not session.get(Game, code):
            return code
    raise HTTPException(500, "Could not allocate a room code")


def _create_next_round(session: Session, game: Game) -> Round:
    existing = session.exec(select(Round).where(Round.game_id == game.id)).all()
    if len(existing) >= game.rounds_planned:
        raise HTTPException(400, "All rounds already created")
    number = len(existing) + 1
    already = next((r for r in existing if r.number == number), None)
    if already:
        return already
    players = _players(session, game.id)
    round_type = "impostor" if number == game.rounds_planned else "standard"
    round_row = Round(
        id=uuid.uuid4().hex, game_id=game.id, number=number, type=round_type, status="deal"
    )
    session.add(round_row)
    for item in assign_round(session, game, number, players):
        session.add(
            Clip(
                id=uuid.uuid4().hex,
                round_id=round_row.id,
                player_id=item.player_id,
                prompt=item.prompt,
                prompt_family=item.family,
                is_impostor=item.is_impostor,
                status="pending",
            )
        )
    session.commit()
    return round_row


def _room_state(session: Session, game: Game) -> dict:
    players = _players(session, game.id)
    rounds = session.exec(
        select(Round).where(Round.game_id == game.id).order_by(Round.number)
    ).all()
    current = rounds[-1] if rounds else None
    return {
        "code": game.id,
        "theme": game.theme,
        "rounds_planned": game.rounds_planned,
        "status": game.status,
        "players": [{"id": p.id, "name": p.name, "seat": p.seat} for p in players],
        "round_count": len(rounds),
        "current_round": (
            {
                "id": current.id,
                "number": current.number,
                "type": current.type,
                "status": current.status,
            }
            if current
            else None
        ),
    }


def _game_out(game: Game) -> dict:
    return {
        "id": game.id,
        "theme": game.theme,
        "rounds_planned": game.rounds_planned,
        "status": game.status,
        "created_at": game.created_at,
    }


def _player_out(player: Player) -> dict:
    return {
        "id": player.id,
        "game_id": player.game_id,
        "name": player.name,
        "seat": player.seat,
        "total_score": player.total_score,
    }


def _clip_out(clip: Clip, player: Player | None) -> dict:
    score = clip.score
    return {
        "id": clip.id,
        "player_id": clip.player_id,
        "player_name": player.name if player else "?",
        "prompt": clip.prompt,
        "family": clip.prompt_family,
        "is_impostor": clip.is_impostor,
        "status": clip.status,
        "score": score,
        "sound_score": clip.sound_score,
        "vision_score": clip.vision_score,
        "vision_note": clip.vision_note,
        "score_label": label_for_score(score, clip.heard_label) if score is not None else "",
        "heard_label": clip.heard_label,
        "coach_tip": clip.coach_tip,
        "coach_focus": clip.coach_focus,
        "top3": json.loads(clip.top3_json or "[]"),
        "sound_source": clip.sound_source,
        "error": clip.error,
        "replay_url": f"/media/{clip.replay_path}" if clip.replay_path else "",
        "created_at": clip.created_at,
    }


def _round_out(session: Session, round_row: Round) -> dict:
    clips = session.exec(select(Clip).where(Clip.round_id == round_row.id)).all()
    players = {p.id: p for p in _players(session, round_row.game_id)}
    assignments = [
        {
            "clip_id": c.id,
            "player_id": c.player_id,
            "player_name": players[c.player_id].name if c.player_id in players else "?",
            "prompt": c.prompt,
            "family": c.prompt_family,
            "is_impostor": c.is_impostor,
        }
        for c in clips
    ]
    return {
        "id": round_row.id,
        "game_id": round_row.game_id,
        "number": round_row.number,
        "type": round_row.type,
        "status": round_row.status,
        "assignments": assignments,
    }


def _profile_summary(session: Session, player_id: str) -> dict:
    rows = session.exec(
        select(SkillProfile).where(SkillProfile.player_id == player_id, SkillProfile.attempts > 0)
    ).all()
    if not rows:
        return {"superpower": None, "kryptonite": None, "families": []}
    best = max(rows, key=lambda r: r.ema_score)
    worst = min(rows, key=lambda r: r.ema_score)
    return {
        "superpower": {"family": best.family, "ema": round(best.ema_score)},
        "kryptonite": {"family": worst.family, "ema": round(worst.ema_score)},
        "families": [
            {"family": r.family, "ema": round(r.ema_score), "attempts": r.attempts}
            for r in sorted(rows, key=lambda r: -r.ema_score)
        ],
    }


# ---------------------------------------------------------------- health / settings
@app.get("/api/health")
def health():
    return {
        "status": "ok",
        "clap_ready": clap.ready,
        "clap_error": clap.error,
        "mirelo_configured": mirelo_configured(),
        "demo_mode": settings.demo_mode,
        "coach_configured": bool(settings.openai_api_key or settings.anthropic_api_key),
        "coach_model": settings.coach_model,
        "judge_vision": settings.judge_vision,
    }


@app.get("/api/mirelo/status")
async def mirelo_status():
    if not mirelo_configured():
        return {"configured": False, "credits": None, "error": ""}
    try:
        info = await account_info()
        return {
            "configured": True,
            "credits": info.get("credits_available"),
            "spend_capacity": info.get("spend_capacity"),
            "error": "",
        }
    except Exception as exc:
        return {"configured": True, "credits": None, "error": str(exc)[:300]}


@app.post("/api/mirelo/key")
async def mirelo_set_key(body: MireloKeyBody):
    key = body.api_key.strip()
    if not key:
        clear_mirelo_key()
        return await mirelo_status()

    previous = mirelo_key()
    set_mirelo_key(key)
    status = await mirelo_status()
    if status.get("error"):
        # Reject bad keys instead of leaving the game pointed at a dead account.
        if previous:
            set_mirelo_key(previous)
        else:
            clear_mirelo_key()
        detail = status["error"]
        if detail.startswith("401"):
            detail = "Mirelo rejected this key (401 Unauthorized). Check it and try again."
        return {
            "configured": bool(previous),
            "credits": None,
            "error": detail,
        }
    return status


# ---------------------------------------------------------------- games
@app.post("/api/games")
def create_game(body: GameCreate):
    theme = body.theme if body.theme in THEMES else "random"
    names = [n.strip()[:24] for n in body.players if n.strip()]
    if len(names) < 2 or len(names) > 6:
        raise HTTPException(400, "Need 2-6 players")
    with Session(engine) as session:
        game = Game(id=uuid.uuid4().hex, theme=theme, rounds_planned=body.rounds)
        session.add(game)
        players = []
        for seat, name in enumerate(names):
            player = Player(id=uuid.uuid4().hex, game_id=game.id, name=name, seat=seat)
            session.add(player)
            players.append(player)
        session.commit()
        session.refresh(game)
        return {"game": _game_out(game), "players": [_player_out(p) for p in players]}


@app.get("/api/games/{game_id}")
def get_game(game_id: str):
    with Session(engine) as session:
        game = _get_game(session, game_id)
        players = _players(session, game_id)
        rounds = session.exec(
            select(Round).where(Round.game_id == game_id).order_by(Round.number)
        ).all()
        return {
            "game": _game_out(game),
            "players": [_player_out(p) for p in players],
            "rounds": [_round_out(session, r) for r in rounds],
        }


@app.post("/api/games/{game_id}/rounds")
def create_round(game_id: str):
    with Session(engine) as session:
        game = _get_game(session, game_id)
        round_row = _create_next_round(session, game)
        return _round_out(session, round_row)


@app.get("/api/rounds/{round_id}")
def get_round(round_id: str):
    with Session(engine) as session:
        round_row = session.get(Round, round_id)
        if not round_row:
            raise HTTPException(404, "Round not found")
        return _round_out(session, round_row)


# ---------------------------------------------------------------- rooms (QR join)
@app.post("/api/rooms")
def create_room(body: RoomCreate):
    theme = body.theme if body.theme in THEMES else "random"
    with Session(engine) as session:
        game = Game(
            id=_new_room_code(session),
            theme=theme,
            rounds_planned=body.rounds,
            status="lobby",
        )
        session.add(game)
        session.commit()
        session.refresh(game)
        return {"room": _room_state(session, game)}


@app.get("/api/rooms/{code}")
def get_room(code: str):
    with Session(engine) as session:
        game = session.get(Game, code.upper())
        if not game:
            raise HTTPException(404, "Room not found")
        return _room_state(session, game)


@app.post("/api/rooms/{code}/join")
def join_room(code: str, body: JoinBody):
    name = body.name.strip()[:24]
    if not name:
        raise HTTPException(400, "Pick a name first")
    with Session(engine) as session:
        game = session.get(Game, code.upper())
        if not game:
            raise HTTPException(404, "Room not found")
        if game.status != "lobby":
            raise HTTPException(400, "This game already started")
        players = _players(session, game.id)
        if len(players) >= 6:
            raise HTTPException(400, "This room is full (6 players max)")
        if any(p.name.lower() == name.lower() for p in players):
            raise HTTPException(400, "That name is already on the cast")
        player = Player(id=uuid.uuid4().hex, game_id=game.id, name=name, seat=len(players))
        session.add(player)
        session.commit()
        session.refresh(player)
        return {"player": _player_out(player), "room": _room_state(session, game)}


@app.post("/api/rooms/{code}/start")
def start_room(code: str):
    with Session(engine) as session:
        game = session.get(Game, code.upper())
        if not game:
            raise HTTPException(404, "Room not found")
        if game.status != "lobby":
            raise HTTPException(400, "This game already started")
        players = _players(session, game.id)
        if len(players) < 2:
            raise HTTPException(400, "At least 2 players need to join")
        game.status = "playing"
        session.add(game)
        round_row = _create_next_round(session, game)
        return {
            "round": _round_out(session, round_row),
            "players": [_player_out(p) for p in players],
        }


@app.get("/api/players/{player_id}/state")
def player_state(player_id: str):
    with Session(engine) as session:
        player = session.get(Player, player_id)
        if not player:
            raise HTTPException(404, "Player not found")
        game = session.get(Game, player.game_id)
        if not game:
            raise HTTPException(404, "Game not found")
        players = _players(session, game.id)
        rounds = session.exec(
            select(Round).where(Round.game_id == game.id).order_by(Round.number)
        ).all()
        current = rounds[-1] if rounds else None
        state = {
            "player": {"id": player.id, "name": player.name},
            "room": {
                "code": game.id,
                "theme": game.theme,
                "rounds_planned": game.rounds_planned,
                "status": game.status,
                "player_count": len(players),
            },
            "round": None,
            "assignment": None,
            "clip_status": None,
            "phase": "over" if game.status == "finished" else "waiting",
            "vote": None,
        }
        if current:
            clip = session.exec(
                select(Clip).where(Clip.round_id == current.id, Clip.player_id == player.id)
            ).first()
            state["round"] = {
                "id": current.id,
                "number": current.number,
                "type": current.type,
                "status": current.status,
            }
            if clip:
                state["assignment"] = {"prompt": clip.prompt, "family": clip.prompt_family}
                state["clip_status"] = clip.status
            if game.status != "finished":
                if clip is None:
                    state["phase"] = "waiting"
                elif clip.status == "pending":
                    state["phase"] = "record"
                elif clip.status == "processing":
                    state["phase"] = "processing"
                else:
                    state["phase"] = "done"
                if (
                    current.type == "impostor"
                    and current.status == "voting"
                    and clip is not None
                    and clip.status in ("done", "failed")
                ):
                    vote = session.exec(
                        select(Vote).where(
                            Vote.round_id == current.id, Vote.voter_id == player.id
                        )
                    ).first()
                    state["phase"] = "voted" if vote else "vote"
                    state["vote"] = {
                        "voted": bool(vote),
                        "suspects": [
                            {"id": p.id, "name": p.name} for p in players if p.id != player.id
                        ],
                    }
        return state


# ---------------------------------------------------------------- clips
@app.post("/api/rounds/{round_id}/clips")
async def upload_clip(
    round_id: str,
    player_id: str = Form(...),
    video: UploadFile = File(...),
):
    data = await video.read()
    if len(data) < 1000:
        raise HTTPException(400, "Empty recording")
    if len(data) > 60 * 1024 * 1024:
        raise HTTPException(400, "Recording too large")

    with Session(engine) as session:
        round_row = session.get(Round, round_id)
        if not round_row:
            raise HTTPException(404, "Round not found")
        clip = session.exec(
            select(Clip).where(Clip.round_id == round_id, Clip.player_id == player_id)
        ).first()
        if not clip:
            raise HTTPException(404, "No assignment for this player")
        game = session.get(Game, round_row.game_id)
        if not game:
            raise HTTPException(404, "Game not found")

        # Retake: refund the old score before the new one lands.
        if clip.status == "done" and clip.score:
            player = session.get(Player, player_id)
            if player:
                player.total_score = max(0, player.total_score - clip.score)
                session.add(player)

        work = runner.clip_dir(game.id, clip.id)
        work.mkdir(parents=True, exist_ok=True)
        (work / "raw.webm").write_bytes(data)

        clip.status = "processing"
        clip.score = None
        clip.sound_score = None
        clip.vision_score = None
        clip.vision_note = ""
        clip.heard_label = ""
        clip.coach_tip = ""
        clip.replay_path = ""
        clip.audio_path = ""
        clip.error = ""
        session.add(clip)
        round_row.status = "recording"
        session.add(round_row)
        session.commit()

        runner.start_clip_job(clip.id)
        return {"clip_id": clip.id, "status": "processing"}


@app.get("/api/rounds/{round_id}/clips")
def list_clips(round_id: str):
    with Session(engine) as session:
        round_row = session.get(Round, round_id)
        if not round_row:
            raise HTTPException(404, "Round not found")
        clips = session.exec(
            select(Clip)
            .join(Player, Clip.player_id == Player.id)
            .where(Clip.round_id == round_id)
            .order_by(Player.seat)
        ).all()
        players = {p.id: p for p in _players(session, round_row.game_id)}
        out = [_clip_out(c, players.get(c.player_id)) for c in clips]
        all_done = bool(out) and all(c["status"] in ("done", "failed") for c in out)
        return {"clips": out, "all_done": all_done, "round_status": round_row.status}


# ---------------------------------------------------------------- votes / impostor
@app.post("/api/rounds/{round_id}/open-vote")
def open_vote(round_id: str):
    with Session(engine) as session:
        round_row = session.get(Round, round_id)
        if not round_row:
            raise HTTPException(404, "Round not found")
        if round_row.type != "impostor":
            raise HTTPException(400, "Not an impostor round")
        round_row.status = "voting"
        session.add(round_row)
        session.commit()
        return {"ok": True}


@app.get("/api/rounds/{round_id}/vote-status")
def vote_status(round_id: str):
    with Session(engine) as session:
        round_row = session.get(Round, round_id)
        if not round_row:
            raise HTTPException(404, "Round not found")
        players = _players(session, round_row.game_id)
        votes = session.exec(select(Vote).where(Vote.round_id == round_id)).all()
        return {
            "votes_cast": len(votes),
            "total_players": len(players),
            "all_voted": len(votes) >= len(players),
            "voters": [v.voter_id for v in votes],
        }


@app.post("/api/rounds/{round_id}/votes")
def cast_vote(round_id: str, body: VoteCreate):
    with Session(engine) as session:
        round_row = session.get(Round, round_id)
        if not round_row:
            raise HTTPException(404, "Round not found")
        if round_row.type != "impostor":
            raise HTTPException(400, "Not an impostor round")
        players = {p.id for p in _players(session, round_row.game_id)}
        if body.voter_id not in players or body.suspect_id not in players:
            raise HTTPException(400, "Unknown player")
        if body.voter_id == body.suspect_id:
            raise HTTPException(400, "You can't vote for yourself")
        vote = session.exec(
            select(Vote).where(Vote.round_id == round_id, Vote.voter_id == body.voter_id)
        ).first()
        if vote:
            vote.suspect_id = body.suspect_id
        else:
            vote = Vote(
                id=uuid.uuid4().hex,
                round_id=round_id,
                voter_id=body.voter_id,
                suspect_id=body.suspect_id,
            )
        session.add(vote)
        session.commit()
        return {"ok": True}


@app.get("/api/rounds/{round_id}/impostor-result")
def impostor_result(round_id: str):
    with Session(engine) as session:
        round_row = session.get(Round, round_id)
        if not round_row:
            raise HTTPException(404, "Round not found")
        if round_row.type != "impostor":
            raise HTTPException(400, "Not an impostor round")
        if round_row.result_json:
            return json.loads(round_row.result_json)
        if round_row.status == "voting":
            players_count = len(_players(session, round_row.game_id))
            votes_count = len(session.exec(select(Vote).where(Vote.round_id == round_id)).all())
            if votes_count < players_count:
                raise HTTPException(409, "Still waiting for votes")

        clips = session.exec(select(Clip).where(Clip.round_id == round_id)).all()
        players = {p.id: p for p in _players(session, round_row.game_id)}
        impostor_clip = next((c for c in clips if c.is_impostor), None)
        if not impostor_clip:
            raise HTTPException(500, "No impostor assigned")
        impostor_id = impostor_clip.player_id

        votes = session.exec(select(Vote).where(Vote.round_id == round_id)).all()
        counts: dict[str, int] = {}
        for vote in votes:
            counts[vote.suspect_id] = counts.get(vote.suspect_id, 0) + 1
        votes_for_impostor = counts.get(impostor_id, 0)
        caught = len(votes) > 0 and votes_for_impostor > len(votes) / 2

        # A self-vote never earns the impostor the +50: only other players count.
        correct_voters = [
            v.voter_id
            for v in votes
            if v.suspect_id == impostor_id and v.voter_id != impostor_id
        ]
        for voter_id in correct_voters:
            player = session.get(Player, voter_id)
            if player:
                player.total_score += 50
                session.add(player)
        if not caught:
            impostor = session.get(Player, impostor_id)
            if impostor:
                impostor.total_score += 100
                session.add(impostor)

        round_row.status = "done"
        result = {
            "round_id": round_id,
            "impostor_id": impostor_id,
            "impostor_name": players[impostor_id].name if impostor_id in players else "?",
            "caught": caught,
            "votes_for_impostor": votes_for_impostor,
            "total_votes": len(votes),
            "vote_counts": counts,
            "correct_voters": correct_voters,
            "impostor_points": 0 if caught else 100,
            "prompts": [
                {
                    "player_id": c.player_id,
                    "player_name": players[c.player_id].name if c.player_id in players else "?",
                    "prompt": c.prompt,
                    "is_impostor": c.is_impostor,
                }
                for c in clips
            ],
            "votes": [{"voter_id": v.voter_id, "suspect_id": v.suspect_id} for v in votes],
        }
        round_row.result_json = json.dumps(result)
        session.add(round_row)
        session.commit()
        return result


# ---------------------------------------------------------------- scores / highlight
@app.get("/api/games/{game_id}/leaderboard")
def leaderboard(game_id: str):
    with Session(engine) as session:
        _get_game(session, game_id)
        players = _players(session, game_id)
        rows = []
        for p in sorted(players, key=lambda x: -x.total_score):
            summary = _profile_summary(session, p.id)
            rows.append(
                {
                    "id": p.id,
                    "name": p.name,
                    "total_score": p.total_score,
                    "seat": p.seat,
                    **summary,
                }
            )
        return {"players": rows}


@app.post("/api/games/{game_id}/highlight")
async def highlight(game_id: str):
    with Session(engine) as session:
        game = _get_game(session, game_id)
        players = {p.id: p for p in _players(session, game_id)}
        clips = session.exec(
            select(Clip)
            .join(Round, Clip.round_id == Round.id)
            .where(Round.game_id == game_id, Clip.status == "done")
        ).all()
        if not clips:
            raise HTTPException(400, "No finished clips yet")

        ranked = sorted(clips, key=lambda c: (c.score if c.score is not None else 0))
        chosen: list[Clip] = ranked[:3]
        best = ranked[-1]
        if best.id not in {c.id for c in chosen}:
            chosen.append(best)

        items = [
            {
                "player": players[c.player_id].name if c.player_id in players else "?",
                "prompt": c.prompt,
                "score": c.score or 0,
                "label": label_for_score(c.score or 0, c.heard_label),
                "replay": str(MEDIA_DIR / c.replay_path),
            }
            for c in chosen
        ]
        out_dir = MEDIA_DIR / game_id
        out_dir.mkdir(parents=True, exist_ok=True)
        out = out_dir / "highlight.mp4"
        await asyncio.to_thread(
            transcode.make_highlight, items, out, f"MIME MACHINE — {game.theme.upper()}"
        )
        game.status = "finished"
        session.add(game)
        session.commit()
        return {"reel_url": f"/media/{game_id}/highlight.mp4"}


@app.post("/api/games/{game_id}/end")
def end_game(game_id: str):
    with Session(engine) as session:
        game = _get_game(session, game_id)
        game.status = "finished"
        session.add(game)
        session.commit()
        return {"ok": True}


@app.get("/api/games/{game_id}/summary")
def summary(game_id: str):
    with Session(engine) as session:
        game = _get_game(session, game_id)
        players = _players(session, game_id)
        rows = []
        for p in sorted(players, key=lambda x: -x.total_score):
            rows.append(
                {
                    "id": p.id,
                    "name": p.name,
                    "total_score": p.total_score,
                    **_profile_summary(session, p.id),
                }
            )
        reel = MEDIA_DIR / game_id / "highlight.mp4"
        return {
            "game": _game_out(game),
            "players": rows,
            "reel_url": f"/media/{game_id}/highlight.mp4" if reel.exists() else "",
        }
