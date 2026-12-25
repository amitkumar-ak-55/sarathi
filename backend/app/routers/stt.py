from fastapi import APIRouter, Depends, File, Form, HTTPException, Request, UploadFile
from app.config import Settings, get_settings
from app.guardrails import budget_breaker, limiter, validate_audio_size
from app.schemas import LanguageCode, STTTranscribeResponse
from app.session_store import session_store
from app.services.stt import transcribe_audio

router = APIRouter(tags=["stt"])

@router.post("/stt/transcribe", response_model=STTTranscribeResponse)
@limiter.limit("10/minute")
async def transcribe_stt(
    request: Request,
    audio: UploadFile = File(...),
    language_code: LanguageCode = Form("od-IN"),
    settings: Settings = Depends(get_settings),
):
    raw_bytes = await audio.read()
    validate_audio_size(raw_bytes)
    budget_breaker.check_and_increment_stt(settings.DAILY_MAX_STT_CALLS)
    transcript, detected_lang, latency_ms = await transcribe_audio(
        audio_bytes=raw_bytes,
        filename=audio.filename or "audio.webm",
        content_type=audio.content_type or "audio/webm",
        language_code=language_code,
        settings=settings,
    )
    return STTTranscribeResponse(
        transcript=transcript,
        detected_language_code=detected_lang,
        latency_ms=latency_ms,
    )
