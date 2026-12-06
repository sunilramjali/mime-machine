"""Coach agent: one short, physical tip after each replay."""
from __future__ import annotations

import asyncio
import base64
import json
import os
import re
from pathlib import Path

import httpx

from ..config import settings

FOCUSES = ["speed", "size", "clarity", "timing", "object"]

_coach_sem = asyncio.Semaphore(4)

FALLBACK_TIPS = {
    "speed": "Speed is a sound: snap the start, then hold the finish one beat longer.",
    "size": "Make the object twice as big — big shapes read as loud sounds on camera.",
    "clarity": "Freeze at the peak of the action so our eyes can hear the hit.",
    "timing": "Add a tiny pause before the payoff — silence makes the sound land.",
    "object": "Show the object's weight: lift it slowly, then let it drop with a thud.",
}
GENERIC_TIPS = [
    "Exaggerate every move 30% more — the camera eats small gestures.",
    "Keep your hands in frame and mime in profile so the action reads clearly.",
    "Commit to one clear action instead of two half-actions.",
]


def _fallback(focus: str = "", seed: int = 0) -> dict:
    if focus not in FALLBACK_TIPS:
        focus = FOCUSES[seed % len(FOCUSES)]
    return {"tip": FALLBACK_TIPS[focus], "focus": focus}


def guess_focus(prompt: str, heard: str, score: int) -> str:
    p = prompt.lower()
    if score < 35:
        return "clarity"
    if any(w in p for w in ("pour", "spray", "shake", "whisk", "boil", "brush", "bubble")):
        return "speed"
    if any(w in p for w in ("open", "lift", "carry", "stuff", "push", "hang")):
        return "size"
    if any(w in p for w in ("knock", "clap", "pop", "crack", "slam", "stomp", "hit")):
        return "timing"
    if heard and heard.lower() != p:
        return "clarity"
    return "object"


def _parse_json(text: str) -> dict:
    text = text.strip()
    text = re.sub(r"^```(?:json)?|```$", "", text, flags=re.MULTILINE).strip()
    candidates = [text]
    start, end = text.find("{"), text.rfind("}")
    if start != -1 and end > start:
        candidates.append(text[start : end + 1])
    for candidate in candidates:
        try:
            data = json.loads(candidate)
        except Exception:
            continue
        if isinstance(data, dict) and data.get("tip"):
            focus = data.get("focus", "")
            return {
                "tip": _clean_tip(str(data["tip"])),
                "focus": focus if focus in FOCUSES else "",
            }
    # Salvage a truncated JSON object, e.g. '{"tip": "keep your hands up' .
    match = re.search(r'"tip"\s*:\s*"((?:[^"\\]|\\.)*)', text)
    if match:
        raw = match.group(1)
        try:
            raw = json.loads(f'"{raw}"')
        except Exception:
            pass
        tip = _clean_tip(raw)
        if tip:
            return {"tip": tip, "focus": ""}
    if text and not text.startswith("{"):
        tip = _clean_tip(text)
        if tip:
            return {"tip": tip, "focus": ""}
    return {}


def _clean_tip(text: str) -> str:
    """Strip any JSON syntax and enforce the 25-word limit from the spec."""
    text = text.strip().strip('"').strip()
    text = re.sub(r'^\{\s*"tip"\s*:\s*"?', "", text)
    text = re.sub(r'"\s*,\s*"focus"\s*:.*$', "", text, flags=re.DOTALL)
    text = re.sub(r'"\s*\}\s*$', "", text)
    text = text.replace("\\n", " ").replace('\\"', '"')
    text = re.sub(r"\s+", " ", text).strip()
    words = text.split()
    if len(words) > 25:
        text = " ".join(words[:25]).rstrip(",;:-") + "."
    return text


def _system_prompt() -> str:
    return (
        "You are the Mime Machine coach: warm, funny, specific. You give one physical tip "
        "that helps a player communicate an action silently with their body. Never mean. "
        "Max 25 words. Output JSON with exactly two keys: tip (string) and focus "
        "(one of: speed, size, clarity, timing, object)."
    )


def _user_prompt(prompt: str, heard: str, score: int, top3: list[dict], weak: list[str]) -> str:
    guesses = ", ".join(f"{g['prompt']} ({g['prob']:.0%})" for g in top3[:3]) or "none"
    weak_text = ", ".join(weak) if weak else "none yet"
    return (
        f'Prompt the player mimed: "{prompt}".\n'
        f'AI judge score: {score}/100. What the judge "heard": "{heard}".\n'
        f"Judge top guesses: {guesses}.\n"
        f"Player's weak prompt families so far: {weak_text}.\n"
        "If a weak family repeats, mention the pattern naturally. "
        "Give one concrete, physical tip that would make this mime easier to hear. "
        "If the score is 85+, compliment it briefly and add one stretch tip."
    )


def _schema() -> dict:
    return {
        "type": "object",
        "properties": {
            "tip": {"type": "string"},
            "focus": {"type": "string", "enum": FOCUSES},
        },
        "required": ["tip", "focus"],
        "additionalProperties": False,
    }


async def _openai_call(
    prompt: str,
    heard: str,
    score: int,
    top3: list[dict],
    weak: list[str],
    frames: list[Path],
    vision: bool | None = None,
) -> dict:
    base = settings.openai_base_url.rstrip("/")
    if vision is None:
        vision = os.getenv("COACH_VISION", "off").lower() in ("1", "on", "true", "auto")
    content: list[dict] = [{"type": "text", "text": _user_prompt(prompt, heard, score, top3, weak)}]
    if vision:
        for frame in frames[:4]:
            b64 = base64.b64encode(frame.read_bytes()).decode()
            content.append(
                {"type": "image_url", "image_url": {"url": f"data:image/jpeg;base64,{b64}"}}
            )

    body = {
        "model": settings.coach_model,
        "messages": [
            {"role": "system", "content": _system_prompt()},
            {"role": "user", "content": content if vision else content[0]["text"]},
        ],
        "response_format": {
            "type": "json_schema",
            "json_schema": {"name": "coach_tip", "strict": True, "schema": _schema()},
        },
    }
    if settings.coach_model.startswith("gemini"):
        body["max_tokens"] = 800
    else:
        body["max_completion_tokens"] = 1500
        effort = settings.coach_effort
        # gpt-5 models accept "minimal", not "none"; gpt-6 accepts "none".
        if settings.coach_model.startswith("gpt-5") and effort == "none":
            effort = "minimal"
        body["reasoning"] = {"effort": effort}

    async with httpx.AsyncClient(timeout=settings.coach_timeout_s) as client:
        resp = await client.post(
            f"{base}/chat/completions",
            headers={"Authorization": f"Bearer {settings.openai_api_key}"},
            json=body,
        )
        if resp.status_code != 200:
            raise RuntimeError(f"coach {resp.status_code}: {resp.text[:300]}")
        data = resp.json()
        text = (data.get("choices") or [{}])[0].get("message", {}).get("content") or ""
        return _parse_json(text)


async def _anthropic_call(
    prompt: str, heard: str, score: int, top3: list[dict], weak: list[str], frames: list[Path]
) -> dict:
    content: list[dict] = [{"type": "text", "text": _user_prompt(prompt, heard, score, top3, weak)}]
    for frame in frames[:4]:
        content.append(
            {
                "type": "image",
                "source": {
                    "type": "base64",
                    "media_type": "image/jpeg",
                    "data": base64.b64encode(frame.read_bytes()).decode(),
                },
            }
        )
    model = os.getenv("COACH_MODEL", "claude-sonnet-4-20250514")
    body = {
        "model": model,
        "max_tokens": 800,
        "system": _system_prompt(),
        "messages": [{"role": "user", "content": content}],
    }
    async with httpx.AsyncClient(timeout=settings.coach_timeout_s) as client:
        resp = await client.post(
            "https://api.anthropic.com/v1/messages",
            headers={
                "x-api-key": settings.anthropic_api_key,
                "anthropic-version": "2023-06-01",
                "content-type": "application/json",
            },
            json=body,
        )
        if resp.status_code != 200:
            raise RuntimeError(f"coach {resp.status_code}: {resp.text[:300]}")
        data = resp.json()
        text = "".join(part.get("text", "") for part in data.get("content", []))
        return _parse_json(text)


async def coach_clip(
    prompt: str,
    heard: str,
    score: int,
    top3: list[dict],
    weak_families: list[str],
    frames: list[Path],
    seed: int = 0,
) -> dict:
    focus_guess = guess_focus(prompt, heard, score)
    result: dict = {}
    async with _coach_sem:
        try:
            if settings.anthropic_api_key:
                result = await _anthropic_call(prompt, heard, score, top3, weak_families, frames)
            elif settings.openai_api_key:
                result = await _openai_call(prompt, heard, score, top3, weak_families, frames)
        except Exception as exc:
            print(f"[coach] primary call failed: {exc}", flush=True)
            # Retry once as text-only (many proxy models have no vision).
            try:
                if settings.openai_api_key:
                    result = await _openai_call(
                        prompt, heard, score, top3, weak_families, [], vision=False
                    )
            except Exception as exc2:
                print(f"[coach] text fallback failed: {exc2}", flush=True)
                result = {}

    if not result or not result.get("tip"):
        return _fallback(focus_guess, seed)
    if not result.get("focus"):
        result["focus"] = focus_guess
    return result
