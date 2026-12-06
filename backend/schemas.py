"""Pydantic request bodies."""
from __future__ import annotations

from pydantic import BaseModel, Field


class GameCreate(BaseModel):
    theme: str = "random"
    players: list[str] = Field(min_length=1, max_length=6)
    rounds: int = Field(default=3, ge=1, le=5)


class RoomCreate(BaseModel):
    theme: str = "random"
    rounds: int = Field(default=3, ge=1, le=5)


class JoinBody(BaseModel):
    name: str = Field(min_length=1, max_length=24)


class VoteCreate(BaseModel):
    voter_id: str
    suspect_id: str


class MireloKeyBody(BaseModel):
    api_key: str = ""
