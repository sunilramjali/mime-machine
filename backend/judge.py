"""The AI judge: CLAP zero-shot scoring against distractor prompts."""
from __future__ import annotations

import random

import numpy as np

from .clap_engine import ClapEngine
from .config import settings
from .decks import all_prompts

clap = ClapEngine(settings.clap_model)


def _softmax(x: np.ndarray) -> np.ndarray:
    z = x - x.max()
    e = np.exp(z)
    return e / e.sum()


def candidate_texts(prompt: str, clip_id: str, n: int = 9) -> list[str]:
    """True prompt first, then a deterministic mix of distractors."""
    pool = [p.prompt for p in all_prompts() if p.prompt != prompt]
    rng = random.Random(clip_id)
    # Keep family variety: shuffle everything, then prefer unseen families.
    rng.shuffle(pool)
    picked: list[str] = []
    families = {p.family for p in all_prompts() if p.prompt == prompt}
    seen_families: set[str] = set()
    lookup = {p.prompt: p.family for p in all_prompts()}
    for text in pool:
        fam = lookup.get(text, "")
        if fam not in seen_families and len(picked) < n:
            picked.append(text)
            seen_families.add(fam)
    for text in pool:
        if len(picked) >= n:
            break
        if text not in picked:
            picked.append(text)
    return [prompt] + picked[:n]


def label_for_score(score: int, heard: str) -> str:
    if score >= 85:
        return "Foley master"
    if score >= 60:
        return "Convincing"
    if score >= 30:
        return "Sort of?"
    templates = [
        "Sounds like {x}",
        "We heard {x}",
        "That's... {x}?",
        "Basically {x}",
    ]
    heard = (heard or "a mystery").strip()
    return templates[score % len(templates)].format(x=heard.lower())


def fallback_result(reason: str = "judge unavailable") -> dict:
    return {
        "score": 50,
        "heard_label": "something mysterious",
        "score_label": "Sort of?",
        "top3": [],
        "judge_error": reason,
    }


def score_audio(audio_path: str, prompt: str, clip_id: str) -> dict:
    """Score generated audio against the true prompt + 9 distractors."""
    if not clap.ready:
        return fallback_result("CLAP model not loaded")
    texts = candidate_texts(prompt, clip_id)
    try:
        audio_vec = clap.embed_audio(audio_path)
        text_vecs = clap.embed_texts(texts)
    except Exception as exc:  # pragma: no cover - environment dependent
        return fallback_result(str(exc))

    sims = text_vecs @ audio_vec
    probs = _softmax(sims / settings.clap_temperature)
    order = np.argsort(-probs)
    p_true = float(probs[0])
    rank = int(np.where(order == 0)[0][0]) + 1

    score = int(round(100 * p_true))
    if rank == 1:
        score = max(score, 60)
    score = max(0, min(100, score))

    top3 = [
        {"prompt": texts[i], "prob": round(float(probs[i]), 3)}
        for i in list(order[:3])
    ]
    heard = top3[0]["prompt"] if top3 else ""
    return {
        "score": score,
        "heard_label": heard,
        "score_label": label_for_score(score, heard),
        "top3": top3,
        "judge_error": "",
        "rank": rank,
    }
