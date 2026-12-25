from pathlib import Path
from typing import Type

from pydantic_settings import BaseSettings, SettingsConfigDict
from pydantic import Field

class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=str(Path(__file__).resolve().parents[1] / ".env"),
        extra="ignore",
    )

    SARVAM_API_KEY: str = ""
    SARVAM_STT_MODEL: str = "saaras:v4"
    SARVAM_LLM_MODEL: str = "sarvam-105b-conversations"
    SARVAM_TTS_MODEL: str = "bulbul:v4-pro"
    SARVAM_TTS_FALLBACK_MODEL: str = "bulbul:v4-flash"
    ENABLE_PRONUNCIATION_DICT: bool = False
    SARVAM_PRONUNCIATION_DICT_ID: str = ""
    DAILY_MAX_LLM_CALLS: int = 250
    DAILY_MAX_STT_CALLS: int = 150
    DAILY_MAX_TTS_CHARS: int = 75000
    SESSION_TTL_SECONDS: int = 1800
    CORS_ALLOW_ORIGINS: list[str] = ["*"]
    REQUIRE_CLIENT_HEADER: bool = False


settings = Settings()


def get_settings() -> Settings:
    return settings
