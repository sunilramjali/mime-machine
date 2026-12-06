"""Runtime configuration for Mime Machine."""
from __future__ import annotations

import json
import os
from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict

BASE_DIR = Path(__file__).resolve().parent.parent
MEDIA_DIR = BASE_DIR / "media"
DEMO_DIR = BASE_DIR / "demo"
RUNTIME_FILE = BASE_DIR / "runtime.json"


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=str(BASE_DIR / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    # Game
    demo_mode: bool = False
    max_parallel_jobs: int = 6
    database_url: str = f"sqlite:///{BASE_DIR / 'mime.db'}"

    # Mirelo
    mirelo_api_key: str = ""
    mirelo_base_url: str = "https://api.mirelo.ai"
    mirelo_model: str = "sfx-2.0"
    mirelo_timeout_s: float = 180.0

    # Coach LLM
    openai_api_key: str = ""
    openai_base_url: str = "https://api.openai.com/v1"
    anthropic_api_key: str = ""
    coach_model: str = "gpt-6-luna"
    coach_effort: str = "none"
    coach_timeout_s: float = 8.0

    # Judge
    clap_model: str = "laion/clap-htsat-unfused"
    clap_temperature: float = 0.07
    judge_vision: str = "off"  # off | manus
    prebaked_sfx: bool = False  # use demo/prebaked/<prompt-slug>.wav when present
    vision_weight: float = 0.4
    vision_timeout_s: float = 45.0


settings = Settings()


def runtime_settings() -> dict:
    try:
        return json.loads(RUNTIME_FILE.read_text())
    except Exception:
        return {}


def mirelo_key() -> str:
    """Env var wins; then .env; then the key pasted into the game UI."""
    return os.getenv("MIRELO_API_KEY") or settings.mirelo_api_key or str(
        runtime_settings().get("mirelo_api_key", "")
    )


def set_mirelo_key(key: str) -> None:
    data = runtime_settings()
    data["mirelo_api_key"] = key.strip()
    RUNTIME_FILE.write_text(json.dumps(data))
    try:
        RUNTIME_FILE.chmod(0o600)
    except OSError:
        pass


def clear_mirelo_key() -> None:
    data = runtime_settings()
    data.pop("mirelo_api_key", None)
    RUNTIME_FILE.write_text(json.dumps(data))


def mirelo_configured() -> bool:
    return bool(mirelo_key())
