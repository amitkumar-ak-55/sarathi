"""Speech-to-text service backed by Sarvam AI.

Wraps the Sarvam ``speech_to_text.transcribe`` endpoint with Parivahan-specific
keyterm biasing, codec inference, and latency measurement.
"""

from __future__ import annotations

import time

from sarvamai import AsyncSarvamAI

from app.config import Settings
from app.guardrails import MAX_STT_AUDIO_BYTES

# Keyterms that bias Sarvam's STT toward the Parivahan / Sarathi domain.
PARIVAHAN_KEYTERMS = [
    "Parivahan",
    "Sarathi",
    "Online Services",
    "Driving Licence",
    "DL Renewal",
    "Learner Licence",
    "Odisha",
    "Karnataka",
    "Apply Online",
    "Services on DL",
    "Captcha",
    "OTP",
    "Date of Birth",
    "Select State Name",
]

# Mapping of MIME types / file extensions to Sarvam input audio codecs.
_CODEC_BY_MIME = {
    "audio/webm": "webm",
    "video/webm": "webm",
    "audio/wav": "wav",
    "audio/x-wav": "wav",
    "audio/wave": "wav",
    "audio/mpeg": "mp3",
    "audio/mp3": "mp3",
    "audio/ogg": "ogg",
    "application/ogg": "ogg",
}

_CODEC_BY_EXTENSION = {
    ".webm": "webm",
    ".wav": "wav",
    ".mp3": "mp3",
    ".ogg": "ogg",
    ".oga": "ogg",
}

_DEFAULT_CODEC = "webm"


def _infer_audio_codec(filename: str, content_type: str) -> str:
    """Infer the Sarvam ``input_audio_codec`` from MIME type or filename."""
    mime = (content_type or "").split(";", 1)[0].strip().lower()
    if mime in _CODEC_BY_MIME:
        return _CODEC_BY_MIME[mime]

    name = (filename or "").strip().lower()
    if "." in name:
        extension = "." + name.rsplit(".", 1)[1]
        if extension in _CODEC_BY_EXTENSION:
            return _CODEC_BY_EXTENSION[extension]

    return _DEFAULT_CODEC


def get_sarvam_client(settings: Settings) -> AsyncSarvamAI:
    """Create an ``AsyncSarvamAI`` client configured with the subscription key."""
    return AsyncSarvamAI(api_subscription_key=settings.SARVAM_API_KEY)


async def transcribe_audio(
    audio_bytes: bytes,
    filename: str,
    content_type: str,
    language_code: str,
    settings: Settings,
    client: AsyncSarvamAI | None = None,
) -> tuple[str, str, int]:
    """Transcribe an audio clip with Sarvam AI.

    Args:
        audio_bytes: Raw audio payload.
        filename: Original filename (used for codec inference and the upload tuple).
        content_type: MIME type of the payload.
        language_code: BCP-47 language code (e.g. ``"hi-IN"``).
        settings: Application settings providing the Sarvam API key and STT model.
        client: Optional pre-built ``AsyncSarvamAI`` client (reused across calls).

    Returns:
        A tuple of ``(transcript, detected_language_code, latency_ms)``.

    Raises:
        ValueError: If the audio payload is empty or exceeds ``MAX_STT_AUDIO_BYTES``.
    """
    if not audio_bytes:
        raise ValueError("audio_bytes must not be empty")
    if len(audio_bytes) > MAX_STT_AUDIO_BYTES:
        raise ValueError(
            f"audio_bytes exceeds maximum allowed size of {MAX_STT_AUDIO_BYTES} bytes"
        )

    codec = _infer_audio_codec(filename, content_type)
    sarvam_client = client or get_sarvam_client(settings)

    upload_name = filename or "audio.webm"
    upload_mime = content_type or "audio/webm"

    started = time.perf_counter()
    result = await sarvam_client.speech_to_text.transcribe(
        file=(upload_name, audio_bytes, upload_mime),
        model=settings.SARVAM_STT_MODEL,
        mode="codemix",
        language_code=language_code,
        input_audio_codec=codec,
        keyterms=PARIVAHAN_KEYTERMS,
    )
    latency_ms = int((time.perf_counter() - started) * 1000)

    transcript = getattr(result, "transcript", "") or ""
    detected = (
        getattr(result, "language_code", None)
        or getattr(result, "detected_language_code", None)
        or language_code
    )

    return transcript, str(detected), latency_ms
