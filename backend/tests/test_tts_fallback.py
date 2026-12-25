import asyncio
import re

import pytest

from app.config import Settings
from app.services.tts import (
    resolve_tts_voice,
    strip_expressive_tags,
    synthesize_speech,
)

VERIFIED_SPEAKERS = {
    "aparna_hi_customer",
    "ritu_hi_customer_warm",
    "simran_hi_recovery",
    "roopa_hi_companion",
}

ALL_TONES = [
    "warm_patient",
    "encouraging",
    "calm_recovery",
    "privacy_reassure",
    "slow_repeat",
]

TAG_PATTERN = re.compile(r"\[[^\]]*\]|<[^>]*>")


def _make_settings() -> Settings:
    return Settings(
        SARVAM_API_KEY="test-key",
        SARVAM_TTS_MODEL="bulbul:v4-pro",
        SARVAM_TTS_FALLBACK_MODEL="bulbul:v4-flash",
    )


class _RecordingTTS:
    """Synchronous mock for client.text_to_speech.convert_stream.

    Records every kwargs dict passed to convert_stream and returns an async
    generator that either raises (for the primary model) or yields bytes.
    """

    def __init__(self, fail_models=None, payload=b"MP3BYTES"):
        self.fail_models = set(fail_models or [])
        self.payload = payload
        self.calls = []

    def convert_stream(self, **kwargs):
        self.calls.append(kwargs)
        model = kwargs.get("model")

        async def _gen():
            if model in self.fail_models:
                raise RuntimeError("503")
            yield self.payload

        return _gen()


class _MockClient:
    def __init__(self, tts):
        self.text_to_speech = tts


def test_tone_mapping_uses_verified_personas_without_inline_tags():
    for tone in ALL_TONES:
        voice = resolve_tts_voice(tone)
        assert voice["speaker"] in VERIFIED_SPEAKERS, f"bad speaker for {tone}"
        assert 0.5 <= voice["pace"] <= 2.0
        assert -0.5 <= voice["pitch"] <= 0.5
        assert 0.1 <= voice["loudness"] <= 2.5
        assert 0.01 <= voice["temperature"] <= 1.0

    tts = _RecordingTTS(fail_models=set(), payload=b"MP3BYTES")
    client = _MockClient(tts)
    settings = _make_settings()

    raw_text = "[warm] नमस्ते <pause> कृपया क्लिक करें"
    audio, model_used, fallback_used = asyncio.run(
        synthesize_speech(
            text=raw_text,
            language_code="hi-IN",
            bulbul_tone="warm_patient",
            pace_override=None,
            settings=settings,
            client=client,
        )
    )

    assert audio == b"MP3BYTES"
    assert model_used == "bulbul:v4-pro"
    assert fallback_used is False
    assert len(tts.calls) == 1
    sent_text = tts.calls[0]["text"]
    assert not TAG_PATTERN.search(sent_text), f"tags leaked: {sent_text!r}"
    assert sent_text == "नमस्ते कृपया क्लिक करें"


def test_strip_expressive_tags_before_flash_fallback():
    tts = _RecordingTTS(fail_models={"bulbul:v4-pro"}, payload=b"MP3BYTES")
    client = _MockClient(tts)
    settings = _make_settings()

    raw_text = "[calm] नमस्ते <pause> क्लिक करें"
    audio, model_used, fallback_used = asyncio.run(
        synthesize_speech(
            text=raw_text,
            language_code="hi-IN",
            bulbul_tone="calm_recovery",
            pace_override=None,
            settings=settings,
            client=client,
        )
    )

    assert audio == b"MP3BYTES"
    assert model_used == "bulbul:v4-flash"
    assert fallback_used is True

    # Primary attempted first, then fallback.
    assert len(tts.calls) == 2
    assert tts.calls[0]["model"] == "bulbul:v4-pro"
    assert tts.calls[1]["model"] == "bulbul:v4-flash"

    sent_kwargs = tts.calls[1]
    assert sent_kwargs["text"] == "नमस्ते क्लिक करें"
    assert not TAG_PATTERN.search(sent_kwargs["text"])


def test_pace_override_clamped():
    assert resolve_tts_voice("warm_patient", pace_override=0.85)["pace"] == pytest.approx(0.85)
    assert resolve_tts_voice("warm_patient", pace_override=3.0)["pace"] == pytest.approx(2.0)
    assert resolve_tts_voice("warm_patient", pace_override=0.1)["pace"] == pytest.approx(0.5)


def test_strip_expressive_tags_helper():
    assert strip_expressive_tags("[calm] नमस्ते <pause> क्लिक करें") == "नमस्ते क्लिक करें"
    assert strip_expressive_tags("plain text") == "plain text"
