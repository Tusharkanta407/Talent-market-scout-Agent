"""Runtime settings loaded from environment / .env files."""

from __future__ import annotations

import os
from dataclasses import dataclass, field
from functools import lru_cache
from pathlib import Path

from dotenv import load_dotenv

BACKEND_DIR = Path(__file__).resolve().parent.parent
REPO_DIR = BACKEND_DIR.parent

# backend/.env wins over the repo-root .env; real environment variables win over both.
load_dotenv(BACKEND_DIR / ".env", override=False)
load_dotenv(REPO_DIR / ".env", override=False)


def _env(*names: str, default: str = "") -> str:
    """First non-empty value among several names (lets old misspelled keys keep working)."""
    for name in names:
        value = os.getenv(name)
        if value and value.strip():
            return value.strip()
    return default


def _int(name: str, default: int) -> int:
    try:
        return int(_env(name, default=str(default)))
    except ValueError:
        return default


@dataclass(frozen=True)
class Settings:
    openrouter_api_key: str = field(default_factory=lambda: _env("OPENROUTER_API_KEY"))
    openrouter_base_url: str = field(
        default_factory=lambda: _env("OPENROUTER_BASE_URL", default="https://openrouter.ai/api/v1")
    )
    llm_model: str = field(default_factory=lambda: _env("LLM_MODEL", default="openai/gpt-4o-mini"))
    llm_fallback_model: str = field(
        default_factory=lambda: _env("LLM_FALLBACK_MODEL", default="anthropic/claude-haiku-4.5")
    )
    llm_timeout_s: int = field(default_factory=lambda: _int("LLM_TIMEOUT_S", 90))

    adzuna_app_id: str = field(default_factory=lambda: _env("ADZUNA_APP_ID"))
    adzuna_app_key: str = field(default_factory=lambda: _env("ADZUNA_APP_KEY", "AZUNA_API_KEY", "ADZUNA_API_KEY"))
    serpapi_api_key: str = field(default_factory=lambda: _env("SERPAPI_API_KEY", "SERPAI_API_KEY", "SERP_API_KEY"))
    jsearch_api_key: str = field(
        default_factory=lambda: _env("JSEARCH_RAPIDAPI_KEY", "J_SEARCH_ENGINE_API_KEY", "RAPIDAPI_KEY")
    )

    database_url: str = field(default_factory=lambda: _env("DATABASE_URL", "SUPABASE_DB_URL"))
    data_dir: Path = field(default_factory=lambda: Path(_env("DATA_DIR", default=str(BACKEND_DIR / "data"))))
    cache_dir: Path = field(default_factory=lambda: Path(_env("CACHE_DIR", default=str(BACKEND_DIR / ".cache"))))
    cache_ttl_hours: int = field(default_factory=lambda: _int("CACHE_TTL_HOURS", 24))

    cors_origins: tuple[str, ...] = field(
        default_factory=lambda: tuple(
            o.strip() for o in _env("CORS_ORIGINS", default="http://localhost:3000").split(",") if o.strip()
        )
    )

    # Agent tuning. Thresholds are explained in README / write-up.
    min_postings: int = field(default_factory=lambda: _int("MIN_POSTINGS", 25))
    target_postings: int = field(default_factory=lambda: _int("TARGET_POSTINGS", 120))
    max_fetch_retries: int = field(default_factory=lambda: _int("MAX_FETCH_RETRIES", 2))
    max_clarify_rounds: int = field(default_factory=lambda: _int("MAX_CLARIFY_ROUNDS", 2))
    batch_size: int = field(default_factory=lambda: _int("BATCH_SIZE", 25))
    max_tool_calls_per_fetch: int = field(default_factory=lambda: _int("MAX_TOOL_CALLS_PER_FETCH", 6))
    source_timeout_s: int = field(default_factory=lambda: _int("SOURCE_TIMEOUT_S", 20))
    # Pages requested per source per search call (Adzuna: 50/page, JSearch: 10/page, SerpAPI: 10/page).
    adzuna_pages: int = field(default_factory=lambda: _int("ADZUNA_PAGES", 1))
    jsearch_pages: int = field(default_factory=lambda: _int("JSEARCH_PAGES", 2))
    serpapi_pages: int = field(default_factory=lambda: _int("SERPAPI_PAGES", 2))

    @property
    def sources_configured(self) -> dict[str, bool]:
        return {
            "adzuna": bool(self.adzuna_app_id and self.adzuna_app_key),
            "jsearch": bool(self.jsearch_api_key),
            "serpapi": bool(self.serpapi_api_key),
        }


@lru_cache
def get_settings() -> Settings:
    return Settings()
