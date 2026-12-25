"""Unit tests for app.guardrails — zero live calls, pure in-process logic."""

from datetime import datetime, timezone

import pytest
from fastapi import HTTPException
from starlette.requests import Request

from app.guardrails import (
    DailyBudgetBreaker,
    DailyCapReachedError,
    get_real_client_ip,
    validate_audio_size,
)


# ---------------------------------------------------------------------------
# DailyBudgetBreaker: per-counter caps
# ---------------------------------------------------------------------------


def test_llm_cap_allows_two_then_raises():
    breaker = DailyBudgetBreaker()
    breaker.check_and_increment_llm(limit=2)
    breaker.check_and_increment_llm(limit=2)
    assert breaker.llm_calls == 2

    with pytest.raises(DailyCapReachedError) as exc_info:
        breaker.check_and_increment_llm(limit=2)
    assert str(exc_info.value) == "daily_demo_cap_reached"
    # Counter must not have been incremented past the cap.
    assert breaker.llm_calls == 2


def test_stt_cap_allows_two_then_raises():
    breaker = DailyBudgetBreaker()
    breaker.check_and_increment_stt(limit=2)
    breaker.check_and_increment_stt(limit=2)
    assert breaker.stt_calls == 2

    with pytest.raises(DailyCapReachedError) as exc_info:
        breaker.check_and_increment_stt(limit=2)
    assert str(exc_info.value) == "daily_demo_cap_reached"
    assert breaker.stt_calls == 2


def test_tts_cap_counts_chars_and_raises_on_overflow():
    breaker = DailyBudgetBreaker()
    breaker.check_and_increment_tts(chars=30, limit=50)
    assert breaker.tts_chars == 30

    # 30 + 30 = 60 > 50 -> must raise and leave counter untouched.
    with pytest.raises(DailyCapReachedError) as exc_info:
        breaker.check_and_increment_tts(chars=30, limit=50)
    assert str(exc_info.value) == "daily_demo_cap_reached"
    assert breaker.tts_chars == 30


# ---------------------------------------------------------------------------
# DailyBudgetBreaker: automatic UTC midnight reset via injected clock
# ---------------------------------------------------------------------------


def test_utc_midnight_resets_all_counters_without_explicit_reset():
    current_dt = [datetime(2026, 12, 26, 23, 59, 59, tzinfo=timezone.utc)]
    breaker = DailyBudgetBreaker(now_fn=lambda: current_dt[0])

    # Fill every counter to its cap on day 1.
    breaker.check_and_increment_llm(limit=1)
    breaker.check_and_increment_stt(limit=1)
    breaker.check_and_increment_tts(chars=10, limit=10)
    assert breaker.llm_calls == 1
    assert breaker.stt_calls == 1
    assert breaker.tts_chars == 10

    # All counters are full -> each must raise.
    with pytest.raises(DailyCapReachedError):
        breaker.check_and_increment_llm(limit=1)
    with pytest.raises(DailyCapReachedError):
        breaker.check_and_increment_stt(limit=1)
    with pytest.raises(DailyCapReachedError):
        breaker.check_and_increment_tts(chars=10, limit=10)

    # Cross UTC midnight — no explicit reset() call.
    current_dt[0] = datetime(2026, 12, 27, 0, 0, 1, tzinfo=timezone.utc)

    # Counters must auto-reset and accept fresh usage.
    breaker.check_and_increment_llm(limit=1)
    breaker.check_and_increment_stt(limit=1)
    breaker.check_and_increment_tts(chars=10, limit=10)
    assert breaker.llm_calls == 1
    assert breaker.stt_calls == 1
    assert breaker.tts_chars == 10


# ---------------------------------------------------------------------------
# get_real_client_ip
# ---------------------------------------------------------------------------


def _make_request(headers=None, client=("198.51.100.7", 12345)):
    scope = {
        "type": "http",
        "method": "GET",
        "path": "/",
        "headers": headers or [],
        "client": client,
    }
    return Request(scope)


def test_get_real_client_ip_leftmost_public():
    request = _make_request(
        headers=[(b"x-forwarded-for", b"203.0.113.45, 10.0.0.2")],
    )
    assert get_real_client_ip(request) == "203.0.113.45"


def test_get_real_client_ip_skips_invalid_token():
    request = _make_request(
        headers=[(b"x-forwarded-for", b"invalid, 203.0.113.45")],
    )
    assert get_real_client_ip(request) == "203.0.113.45"


def test_get_real_client_ip_private_only_returns_first_private():
    request = _make_request(
        headers=[(b"x-forwarded-for", b"10.0.0.2, 192.168.1.1")],
    )
    assert get_real_client_ip(request) == "10.0.0.2"


def test_get_real_client_ip_missing_header_falls_back_to_scope_client():
    request = _make_request(headers=[], client=("198.51.100.7", 12345))
    assert get_real_client_ip(request) == "198.51.100.7"


# ---------------------------------------------------------------------------
# validate_audio_size
# ---------------------------------------------------------------------------


def test_validate_audio_size_empty_raises_400():
    with pytest.raises(HTTPException) as exc_info:
        validate_audio_size(b"")
    assert exc_info.value.status_code == 400


def test_validate_audio_size_too_large_raises_413():
    oversized = b"x" * (3 * 1024 * 1024 + 1)
    with pytest.raises(HTTPException) as exc_info:
        validate_audio_size(oversized)
    assert exc_info.value.status_code == 413


def test_validate_audio_size_valid_returns_none():
    assert validate_audio_size(b"x" * 1024) is None
