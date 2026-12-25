"""Text-to-speech service for Saarthi using Sarvam AI Bulbul models.

Phase 0 Test 4 findings (verified against sarvamai==0.1.52):
- Inline expressive tags such as ``[calm]`` or ``<calm>`` are spoken aloud as
  literal words by Bulbul V4 Pro. We therefore NEVER inject tags into the text
  and always strip any tags that may arrive from upstream before synthesis.
- Tone is mapped server-side to verified Bulbul V4 Pro / V4 persona speaker IDs
  plus prosody parameters (pace, pitch, loudness, temperature).
"""

from __future__ import annotations

import asyncio
import re
from typing import Any

from sarvamai import AsyncSarvamAI

from app.config import Settings

# ---------------------------------------------------------------------------
# Constants
# ---------------------------------------------------------------------------

_TAG_PATTERN = re.compile(r"\[[^\]]+\]|<[^>]+>")
_WHITESPACE_PATTERN = re.compile(r"\s+")

_DEFAULT_TONE = "warm_patient"

# Verified Bulbul V4 Pro / V4 persona speaker IDs + prosody per tone.
_TONE_VOICES: dict[str, dict[str, Any]] = {
    "warm_patient": {
        "speaker": "aparna_hi_customer",
        "pace": 0.95,
        "pitch": 0.0,
        "loudness": 1.05,
        "temperature": 0.55,
    },
    "encouraging": {
        "speaker": "ritu_hi_customer_warm",
        "pace": 1.0,
        "pitch": 0.05,
        "loudness": 1.1,
        "temperature": 0.6,
    },
    "calm_recovery": {
        "speaker": "simran_hi_recovery",
        "pace": 0.92,
        "pitch": -0.05,
        "loudness": 1.0,
        "temperature": 0.45,
    },
    "privacy_reassure": {
        "speaker": "roopa_hi_companion",
        "pace": 0.90,
        "pitch": -0.05,
        "loudness": 0.95,
        "temperature": 0.4,
    },
    "slow_repeat": {
        "speaker": "aparna_hi_customer",
        "pace": 0.82,
        "pitch": 0.0,
        "loudness": 1.05,
        "temperature": 0.4,
    },
}

_PACE_MIN = 0.5
_PACE_MAX = 2.0
_PITCH_MIN = -0.5
_PITCH_MAX = 0.5
_LOUDNESS_MIN = 0.1
_LOUDNESS_MAX = 2.5
_TEMPERATURE_MIN = 0.01
_TEMPERATURE_MAX = 1.0

_TTS_TIMEOUT_SECONDS = 6.0
_SAMPLE_RATE = 22050
_OUTPUT_CODEC = "mp3"


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------


def _clamp(value: float, low: float, high: float) -> float:
    """Clamp ``value`` into the inclusive range ``[low, high]``."""
    return max(low, min(high, value))


def strip_expressive_tags(text: str) -> str:
    """Remove inline ``[...]`` and ``<...>`` tags and collapse whitespace.

    Bulbul V4 Pro speaks inline tags aloud as words, so any tag-like content
    must be stripped before synthesis.
    """
    if not text:
        return ""
    cleaned = _TAG_PATTERN.sub(" ", text)
    return _WHITESPACE_PATTERN.sub(" ", cleaned).strip()


def resolve_tts_voice(tone: str, pace_override: float | None = None) -> dict:
    """Resolve a ``bulbul_tone`` to a verified speaker ID and prosody settings.

    Unknown tones fall back gracefully to ``"warm_patient"``. All prosody
    values are clamped to safe ranges; ``pace_override`` (when provided) is
    clamped to ``[0.5, 2.0]`` and overrides the tone's default pace.
    """
    voice = _TONE_VOICES.get(tone) or _TONE_VOICES[_DEFAULT_TONE]

    pace = voice["pace"]
    if pace_override is not None:
        pace = pace_override

    return {
        "speaker": voice["speaker"],
        "pace": _clamp(float(pace), _PACE_MIN, _PACE_MAX),
        "pitch": _clamp(float(voice["pitch"]), _PITCH_MIN, _PITCH_MAX),
        "loudness": _clamp(float(voice["loudness"]), _LOUDNESS_MIN, _LOUDNESS_MAX),
        "temperature": _clamp(
            float(voice["temperature"]), _TEMPERATURE_MIN, _TEMPERATURE_MAX
        ),
    }


def _build_kwargs(
    *,
    text: str,
    language_code: str,
    model: str,
    voice: dict,
    settings: Settings,
) -> dict[str, Any]:
    """Build the ``text_to_speech.convert_stream`` kwargs for a model call."""
    kwargs: dict[str, Any] = {
        "text": text,
        "language_code": language_code,
        "model": model,
        "speaker": voice["speaker"],
        "pitch": voice["pitch"],
        "pace": voice["pace"],
        "loudness": voice["loudness"],
        "temperature": voice["temperature"],
        "output_audio_codec": _OUTPUT_CODEC,
        "speech_sample_rate": _SAMPLE_RATE,
        "enable_preprocessing": True,
    }
    if settings.ENABLE_PRONUNCIATION_DICT and settings.SARVAM_PRONUNCIATION_DICT_ID:
        kwargs["dict_id"] = settings.SARVAM_PRONUNCIATION_DICT_ID
    return kwargs


async def _stream_audio(
    client: AsyncSarvamAI, kwargs: dict[str, Any]
) -> bytes:
    """Stream audio chunks from Sarvam TTS and return the concatenated bytes."""
    chunks: list[bytes] = []

    async def _consume() -> None:
        async for chunk in client.text_to_speech.convert_stream(**kwargs):
            if chunk:
                chunks.append(chunk)

    await asyncio.wait_for(_consume(), timeout=_TTS_TIMEOUT_SECONDS)
    return b"".join(chunks)


# ---------------------------------------------------------------------------
# Public API
# ---------------------------------------------------------------------------


async def synthesize_speech(
    text: str,
    language_code: str,
    bulbul_tone: str,
    pace_override: float | None,
    settings: Settings,
    client: AsyncSarvamAI | None = None,
) -> tuple[bytes, str, bool]:
    """Synthesize speech with the primary TTS model, falling back if needed.

    Returns ``(mp3_bytes, model_used, fallback_used)``.
    """
    primary_model = settings.SARVAM_TTS_MODEL
    fallback_model = settings.SARVAM_TTS_FALLBACK_MODEL

    voice = resolve_tts_voice(bulbul_tone, pace_override)
    clean_text = strip_expressive_tags(text)

    owns_client = client is None
    if client is None:
        client = AsyncSarvamAI(
            api_subscription_key=settings.SARVAM_API_KEY,
            timeout=_TTS_TIMEOUT_SECONDS,
        )

    try:
        # --- Primary model -------------------------------------------------
        primary_kwargs = _build_kwargs(
            text=clean_text,
            language_code=language_code,
            model=primary_model,
            voice=voice,
            settings=settings,
        )
        try:
            primary_bytes = await _stream_audio(client, primary_kwargs)
        except Exception:
            primary_bytes = b""

        if primary_bytes:
            return primary_bytes, primary_model, False

        # --- Fallback model ------------------------------------------------
        if primary_model == fallback_model:
            return primary_bytes, primary_model, False

        fallback_text = strip_expressive_tags(text)
        fallback_kwargs = _build_kwargs(
            text=fallback_text,
            language_code=language_code,
            model=fallback_model,
            voice=voice,
            settings=settings,
        )
        fallback_bytes = await _stream_audio(client, fallback_kwargs)
        return fallback_bytes, fallback_model, True
    finally:
        if owns_client:
            close = getattr(client, "close", None)
            if callable(close):
                result = close()
                if asyncio.iscoroutine(result):
                    await result
