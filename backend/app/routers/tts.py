from fastapi import APIRouter, Depends, Request, Response
from app.config import Settings, get_settings
from app.guardrails import budget_breaker, limiter
from app.schemas import TTSSpeakRequest
from app.services.tts import synthesize_speech

router = APIRouter(tags=["tts"])


@router.post("/tts/speak")
@limiter.limit("25/minute")
async def tts_speak(
    request: Request,
    body: TTSSpeakRequest,
    settings: Settings = Depends(get_settings),
):
    budget_breaker.check_and_increment_tts(len(body.text), settings.DAILY_MAX_TTS_CHARS)

    audio_bytes, model_used, fallback_used = await synthesize_speech(
        text=body.text,
        language_code=body.language_code,
        bulbul_tone=body.bulbul_tone,
        pace_override=body.pace_override,
        settings=settings,
    )

    return Response(
        content=audio_bytes,
        media_type="audio/mpeg",
        headers={
            "X-TTS-Model": model_used,
            "X-TTS-Fallback": "true" if fallback_used else "false",
        },
    )
