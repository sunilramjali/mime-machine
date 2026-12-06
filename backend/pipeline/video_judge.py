"""Optional video judge: Manus video analysis scoring the silent mime itself.

Enabled with JUDGE_VISION=manus. Uses the `manus-analyze-video` CLI on the silent
clip.mp4 (not the replay, so Mirelo's audio cannot bias the body-language read).
"""
from __future__ import annotations

import asyncio
import json
import re
import subprocess
from pathlib import Path

from ..config import settings

_SEM = asyncio.Semaphore(3)

_PROMPT = (
    "This is a five-second silent video of a player in a mime game. "
    "The action they were asked to mime is: {prompt!r}. "
    "Judge only the body language and visible action — there is no audio to consider. "
    "Rate 0-100 how clearly a stranger could recognize that exact action from this clip. "
    'Reply with one JSON object only: {{"score": <integer 0-100>, "reason": "<max 20 words>"}}.'
)


def _parse(text: str) -> dict | None:
    for raw in reversed(re.findall(r"\{[^{}]*\}", text, re.S)):
        try:
            data = json.loads(raw)
        except json.JSONDecodeError:
            continue
        score = data.get("score")
        if isinstance(score, (int, float)):
            return {
                "score": max(0, min(100, int(round(score)))),
                "note": str(data.get("reason", ""))[:200],
            }
    return None


def _run(clip: Path, prompt: str) -> dict | None:
    proc = subprocess.run(
        ["manus-analyze-video", str(clip), _PROMPT.format(prompt=prompt)],
        capture_output=True,
        text=True,
        timeout=settings.vision_timeout_s,
        cwd="/tmp",
    )
    output = (proc.stdout or "") + "\n" + (proc.stderr or "")
    if proc.returncode != 0:
        print(f"[vision] exit {proc.returncode}: {output[-300:]}", flush=True)
        return None
    result = _parse(output)
    if not result:
        print(f"[vision] no JSON in output: {output[-300:]}", flush=True)
    return result


async def score_video(clip: Path, prompt: str) -> dict | None:
    """Return {score, note} for the silent clip, or None when disabled/unavailable."""
    if settings.judge_vision != "manus":
        return None
    try:
        async with _SEM:
            return await asyncio.to_thread(_run, clip, prompt)
    except Exception as exc:  # timeout, missing CLI, parse failure
        print(f"[vision] failed: {exc}", flush=True)
        return None
