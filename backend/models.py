"""Database models for Mime Machine."""
from __future__ import annotations

from datetime import datetime, timezone

from sqlmodel import Field, SQLModel


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class Game(SQLModel, table=True):
    id: str = Field(primary_key=True)
    theme: str = "random"
    rounds_planned: int = 3
    status: str = "playing"  # playing | finished
    created_at: datetime = Field(default_factory=utcnow)


class Player(SQLModel, table=True):
    id: str = Field(primary_key=True)
    game_id: str = Field(index=True)
    name: str
    seat: int = 0
    total_score: int = 0


class Round(SQLModel, table=True):
    id: str = Field(primary_key=True)
    game_id: str = Field(index=True)
    number: int = 1
    type: str = "standard"  # standard | impostor
    status: str = "deal"  # deal | recording | reveal | voting | done
    result_json: str = ""
    created_at: datetime = Field(default_factory=utcnow)


class Clip(SQLModel, table=True):
    id: str = Field(primary_key=True)
    round_id: str = Field(index=True)
    player_id: str = Field(index=True)
    prompt: str = ""
    prompt_family: str = ""
    is_impostor: bool = False
    status: str = "pending"  # pending | processing | done | failed
    video_path: str = ""
    audio_path: str = ""
    replay_path: str = ""
    score: int | None = None
    sound_score: int | None = None
    vision_score: int | None = None
    vision_note: str = ""
    heard_label: str = ""
    coach_tip: str = ""
    coach_focus: str = ""
    top3_json: str = "[]"
    sound_source: str = ""  # mirelo | demo | fallback
    error: str = ""
    created_at: datetime = Field(default_factory=utcnow)


class Vote(SQLModel, table=True):
    id: str = Field(primary_key=True)
    round_id: str = Field(index=True)
    voter_id: str = ""
    suspect_id: str = ""


class SkillProfile(SQLModel, table=True):
    id: str = Field(primary_key=True)
    player_id: str = Field(index=True)
    family: str = ""
    ema_score: float = 50.0
    attempts: int = 0
