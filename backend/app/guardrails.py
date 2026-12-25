"""Guardrails: daily budget breaker, rate limiter, client IP extraction, audio validation."""

from __future__ import annotations

import ipaddress
import threading
from datetime import datetime, timezone
from typing import Callable, Optional

from fastapi import HTTPException, Request
from slowapi import Limiter

MAX_STT_AUDIO_BYTES = 3 * 1024 * 1024  # 3 MB


class DailyCapReachedError(Exception):
    """Raised when any daily budget limit is exceeded."""


class DailyBudgetBreaker:
    """Thread-safe daily budget breaker for LLM calls, STT calls, and TTS characters."""

    def __init__(self, now_fn: Optional[Callable[[], datetime]] = None) -> None:
        # RLock is required: check_and_increment_* holds the lock while calling
        # _reset_if_new_day(), which also acquires the lock.
        self._lock = threading.RLock()
        self._now_fn = now_fn or (lambda: datetime.now(timezone.utc))
        self._day = self._now_fn().date()
        self.llm_calls = 0
        self.stt_calls = 0
        self.tts_chars = 0

    def _reset_if_new_day(self) -> None:
        current_day = self._now_fn().date()
        if current_day != self._day:
            self._day = current_day
            self.llm_calls = 0
            self.stt_calls = 0
            self.tts_chars = 0

    def check_and_increment_llm(self, limit: int) -> None:
        with self._lock:
            self._reset_if_new_day()
            if self.llm_calls >= limit:
                raise DailyCapReachedError("daily_demo_cap_reached")
            self.llm_calls += 1

    def check_and_increment_stt(self, limit: int) -> None:
        with self._lock:
            self._reset_if_new_day()
            if self.stt_calls >= limit:
                raise DailyCapReachedError("daily_demo_cap_reached")
            self.stt_calls += 1

    def check_and_increment_tts(self, chars: int, limit: int) -> None:
        with self._lock:
            self._reset_if_new_day()
            if self.tts_chars + chars > limit:
                raise DailyCapReachedError("daily_demo_cap_reached")
            self.tts_chars += chars

    def remaining_pct(self, max_llm: int, max_stt: int, max_tts: int) -> float:
        with self._lock:
            self._reset_if_new_day()

            def _pct(used: int, cap: int) -> float:
                if cap <= 0:
                    return 0.0
                remaining = max(cap - used, 0)
                return (remaining / cap) * 100.0

            pcts = [
                _pct(self.llm_calls, max_llm),
                _pct(self.stt_calls, max_stt),
                _pct(self.tts_chars, max_tts),
            ]
            return round(max(0.0, min(100.0, min(pcts))), 1)

    def reset(self) -> None:
        with self._lock:
            self.llm_calls = 0
            self.stt_calls = 0
            self.tts_chars = 0
            self._day = self._now_fn().date()


def _parse_ip(candidate: str) -> Optional[ipaddress.IPv4Address | ipaddress.IPv6Address]:
    candidate = candidate.strip()
    if not candidate:
        return None
    # Strip optional port for IPv4 (e.g. "1.2.3.4:5678") and brackets for IPv6.
    if candidate.startswith("["):
        end = candidate.find("]")
        if end != -1:
            candidate = candidate[1:end]
    elif candidate.count(":") == 1:
        candidate = candidate.split(":", 1)[0]
    try:
        return ipaddress.ip_address(candidate)
    except ValueError:
        return None


def get_real_client_ip(request: Request) -> str:
    """Extract the real client IP, preferring the leftmost public IP in X-Forwarded-For."""
    forwarded = request.headers.get("x-forwarded-for")
    if forwarded:
        parsed = [_parse_ip(part) for part in forwarded.split(",")]
        valid = [ip for ip in parsed if ip is not None]
        for ip in valid:
            if not ip.is_private:
                return str(ip)
        if valid:
            return str(valid[0])
    if request.client and request.client.host:
        return request.client.host
    return "127.0.0.1"


limiter = Limiter(key_func=get_real_client_ip)

budget_breaker = DailyBudgetBreaker()


def validate_audio_size(raw_bytes: bytes) -> None:
    """Validate raw audio payload size, raising HTTPException on empty/oversized input."""
    if len(raw_bytes) == 0:
        raise HTTPException(status_code=400, detail="Audio is empty")
    if len(raw_bytes) > MAX_STT_AUDIO_BYTES:
        raise HTTPException(status_code=413, detail="Audio exceeds 3 MB limit")


def verify_client_header(request: Request, require: bool = False) -> Optional[str]:
    """Check the X-Saarthi-Client header; raise 400 if required and missing."""
    value = request.headers.get("X-Saarthi-Client")
    if require and not value:
        raise HTTPException(status_code=400, detail="Missing X-Saarthi-Client")
    return value
