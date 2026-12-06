"""Director agent: picks prompts and impostor decoys."""
from __future__ import annotations

import random
from dataclasses import dataclass

from sqlmodel import Session, select

from ..decks import (
    Prompt,
    all_prompts,
    easy_prompts,
    find_prompt,
    impostor_pairs,
    theme_prompts,
)
from ..judge import clap
from ..models import Clip, Game, Player, Round, SkillProfile


@dataclass
class Assignment:
    player_id: str
    player_name: str
    prompt: str
    family: str
    is_impostor: bool = False


def _profiles(session: Session, player_ids: list[str]) -> dict[tuple[str, str], SkillProfile]:
    rows = session.exec(
        select(SkillProfile).where(SkillProfile.player_id.in_(player_ids))
    ).all()
    return {(row.player_id, row.family): row for row in rows}


def _used_prompts(session: Session, game_id: str) -> dict[str, set[str]]:
    rows = session.exec(
        select(Clip.player_id, Clip.prompt)
        .join(Round, Clip.round_id == Round.id)
        .where(Round.game_id == game_id)
    ).all()
    used: dict[str, set[str]] = {}
    for player_id, prompt in rows:
        used.setdefault(player_id, set()).add(prompt)
    return used


def _family_weight(ema: float) -> float:
    # Lower skill -> higher weight, but capped so it never feels punishing.
    return max(0.6, min(2.0, 1.0 + (50.0 - ema) / 50.0))


def _weighted_pick(rng: random.Random, prompts: list[Prompt], weights: list[float]) -> Prompt:
    total = sum(weights)
    r = rng.random() * total
    upto = 0.0
    for prompt, weight in zip(prompts, weights):
        upto += weight
        if upto >= r:
            return prompt
    return prompts[-1]


def _pick_decoy(rng: random.Random, main: str, main_family: str) -> Prompt:
    """A decoy whose CLAP text embedding sits in the 0.60-0.85 similarity band."""
    candidates = [p for p in all_prompts() if p.prompt != main]
    if clap.ready:
        try:
            texts = [p.prompt for p in candidates]
            vecs = clap.embed_texts([main] + texts)
            sims = vecs[1:] @ vecs[0]
            band = [(i, float(s)) for i, s in enumerate(sims) if 0.60 <= s <= 0.85]
            if band:
                # Closest to the middle of the band: similar sound, clearly different action.
                i, _ = min(band, key=lambda item: abs(item[1] - 0.72))
                return candidates[i]
            # Nothing in the band: take the closest similarity below 0.9.
            below = [(i, float(s)) for i, s in enumerate(sims) if s < 0.9]
            if below:
                i, _ = max(below, key=lambda item: item[1])
                return candidates[i]
        except Exception:
            pass

    for pair in impostor_pairs():
        if pair["main"] == main:
            found = find_prompt(pair["decoy"])
            if found:
                return found
        if pair["decoy"] == main:
            found = find_prompt(pair["main"])
            if found:
                return found

    same_family = [p for p in candidates if p.family == main_family]
    if same_family:
        return rng.choice(same_family)
    return rng.choice(candidates)


def assign_round(
    session: Session,
    game: Game,
    round_number: int,
    players: list[Player],
    rng: random.Random | None = None,
) -> list[Assignment]:
    rng = rng or random.Random()
    profiles = _profiles(session, [p.id for p in players])
    used = _used_prompts(session, game.id)
    # The last round is always the impostor round, including a quick one-round game.
    is_impostor_round = round_number == game.rounds_planned

    if is_impostor_round:
        pool = easy_prompts() if round_number == 1 else theme_prompts(game.theme)
        if not pool:
            pool = easy_prompts()
        weights = []
        for prompt in pool:
            team_ema = sum(
                profiles[(p.id, prompt.family)].ema_score
                if (p.id, prompt.family) in profiles
                else 50.0
                for p in players
            ) / max(1, len(players))
            weights.append(_family_weight(team_ema))
        main = _weighted_pick(rng, pool, weights)
        impostor = rng.choice(players)
        decoy = _pick_decoy(rng, main.prompt, main.family)
        out = []
        for player in players:
            chosen = decoy if player.id == impostor.id else main
            out.append(
                Assignment(
                    player_id=player.id,
                    player_name=player.name,
                    prompt=chosen.prompt,
                    family=chosen.family,
                    is_impostor=player.id == impostor.id,
                )
            )
        return out

    pool = easy_prompts() if round_number == 1 else theme_prompts(game.theme)
    if len(pool) < len(players):
        seen = {p.prompt for p in pool}
        pool = pool + [p for p in easy_prompts() if p.prompt not in seen]

    assigned: set[str] = set()
    out: list[Assignment] = []
    for player in players:
        candidates = [
            p for p in pool if p.prompt not in used.get(player.id, set()) and p.prompt not in assigned
        ]
        if not candidates:
            candidates = [p for p in pool if p.prompt not in assigned]
        if not candidates:
            candidates = pool
        weights = []
        for prompt in candidates:
            profile = profiles.get((player.id, prompt.family))
            ema = profile.ema_score if profile else 50.0
            difficulty_boost = 1.0 + 0.25 * (prompt.difficulty - 1) * max(0, round_number - 1)
            weights.append(_family_weight(ema) * difficulty_boost * rng.uniform(0.85, 1.15))
        chosen = _weighted_pick(rng, candidates, weights)
        assigned.add(chosen.prompt)
        out.append(
            Assignment(
                player_id=player.id,
                player_name=player.name,
                prompt=chosen.prompt,
                family=chosen.family,
                is_impostor=False,
            )
        )
    return out
