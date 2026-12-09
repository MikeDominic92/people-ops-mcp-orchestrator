"""Runtime configuration. Every value has a zero-key default so `python run.py` boots offline."""
from __future__ import annotations

import os
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[2]
PROFILES_DIR = REPO_ROOT / "profiles"
EVALS_DIR = REPO_ROOT / "evals"
FRONTEND_DIST = REPO_ROOT / "frontend" / "dist"

APP_NAME = "GuardFlow"
SEED = 20261207
SEED_ANCHOR = datetime(2026, 12, 7, 9, 0, 0, tzinfo=timezone.utc)
DEFAULT_DATABASE_URL = "sqlite:///./guardflow_demo.db"
DEFAULT_PROFILE = "deepgram-people-ai-ops"
ROLES = ("people_ops", "hiring_manager", "employee_self_service")


@dataclass(frozen=True)
class Settings:
    app_env: str
    llm_mode: str
    default_profile: str
    database_url: str

    @property
    def db_mode(self) -> str:
        return "postgresql" if self.database_url.startswith("postgres") else "sqlite"


def get_settings(database_url: str | None = None) -> Settings:
    return Settings(
        app_env=os.getenv("APP_ENV", "development"),
        llm_mode=os.getenv("APP_LLM_MODE", "mock"),
        default_profile=os.getenv("APP_DEFAULT_PROFILE", DEFAULT_PROFILE),
        database_url=database_url or os.getenv("DATABASE_URL", DEFAULT_DATABASE_URL),
    )
