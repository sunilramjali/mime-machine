"""SQLite engine and session helpers."""
from __future__ import annotations

from sqlmodel import Session, SQLModel, create_engine

from .config import settings

engine = create_engine(
    settings.database_url,
    echo=False,
    connect_args={"check_same_thread": False, "timeout": 30},
)


def init_db() -> None:
    SQLModel.metadata.create_all(engine)
    _ensure_clip_columns()


def _ensure_clip_columns() -> None:
    """SQLModel's create_all does not add columns to an existing table."""
    wanted = {
        "sound_score": "INTEGER",
        "vision_score": "INTEGER",
        "vision_note": "TEXT DEFAULT ''",
    }
    with engine.connect() as conn:
        cols = {row[1] for row in conn.exec_driver_sql("PRAGMA table_info(clip)")}
        for name, sql_type in wanted.items():
            if name not in cols:
                conn.exec_driver_sql(f"ALTER TABLE clip ADD COLUMN {name} {sql_type}")
        conn.commit()


def get_session():
    with Session(engine) as session:
        yield session
