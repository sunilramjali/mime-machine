"""Prompt deck loading and lookup."""
from __future__ import annotations

import json
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path

DECKS_DIR = Path(__file__).resolve().parent / "decks"

THEMES = ["kitchen", "office", "christmas", "random"]
FAMILIES = ["impact", "liquid", "mechanical", "cloth", "food", "nature", "music"]


@dataclass(frozen=True)
class Prompt:
    prompt: str
    family: str
    difficulty: int
    deck: str


@lru_cache(maxsize=1)
def load_decks() -> dict[str, list[Prompt]]:
    decks: dict[str, list[Prompt]] = {}
    for path in sorted(DECKS_DIR.glob("*.json")):
        if path.stem == "impostor":
            continue
        items = json.loads(path.read_text())
        decks[path.stem] = [
            Prompt(
                prompt=item["prompt"],
                family=item.get("family", "impact"),
                difficulty=int(item.get("difficulty", 2)),
                deck=path.stem,
            )
            for item in items
        ]
    return decks


@lru_cache(maxsize=1)
def impostor_pairs() -> list[dict]:
    path = DECKS_DIR / "impostor.json"
    if not path.exists():
        return []
    return json.loads(path.read_text())


def all_prompts() -> list[Prompt]:
    seen: set[str] = set()
    out: list[Prompt] = []
    for deck in load_decks().values():
        for prompt in deck:
            if prompt.prompt not in seen:
                seen.add(prompt.prompt)
                out.append(prompt)
    return out


def theme_prompts(theme: str) -> list[Prompt]:
    decks = load_decks()
    if theme in decks and theme != "easy":
        return decks[theme]
    if theme == "random":
        return decks["random"]
    return decks["random"]


def easy_prompts() -> list[Prompt]:
    return load_decks()["easy"]


def find_prompt(text: str) -> Prompt | None:
    for prompt in all_prompts():
        if prompt.prompt == text:
            return prompt
    return None
