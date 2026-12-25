from fastapi import APIRouter, Depends
from app.config import Settings, get_settings
from app.schemas import HealthResponse
from app.guardrails import budget_breaker

router = APIRouter(tags=["health"])

@router.get("/health", response_model=HealthResponse)
def health(settings: Settings = Depends(get_settings)):
    return HealthResponse(
        status="ok",
        stt_model=settings.SARVAM_STT_MODEL,
        planner_model=settings.SARVAM_LLM_MODEL,
        tts_model=settings.SARVAM_TTS_MODEL,
        daily_budget_remaining_pct=budget_breaker.remaining_pct(
            settings.DAILY_MAX_LLM_CALLS,
            settings.DAILY_MAX_STT_CALLS,
            settings.DAILY_MAX_TTS_CHARS,
        ),
    )
