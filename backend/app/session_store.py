import threading
import time
import uuid
from dataclasses import dataclass, field


@dataclass
class GuideSession:
    session_id: str
    goal_text: str
    language_code: str
    start_url: str
    step_number: int = 0
    history: list[dict] = field(default_factory=list)
    last_url_target: tuple[str, str] | None = None
    repeat_count: int = 0
    created_at: float = 0.0
    updated_at: float = 0.0


class SessionStore:
    def __init__(self, ttl_seconds: int = 1800):
        self.ttl_seconds = ttl_seconds
        self._store: dict[str, GuideSession] = {}
        self._lock = threading.Lock()

    def cleanup_expired(self):
        now = time.monotonic()
        with self._lock:
            expired_ids = [
                sid
                for sid, s in self._store.items()
                if now - s.updated_at > self.ttl_seconds
            ]
            for sid in expired_ids:
                del self._store[sid]

    def create(self, goal_text: str, language_code: str, start_url: str) -> GuideSession:
        now = time.monotonic()
        session_id = uuid.uuid4().hex
        session = GuideSession(
            session_id=session_id,
            goal_text=goal_text,
            language_code=language_code,
            start_url=start_url,
            created_at=now,
            updated_at=now,
        )
        with self._lock:
            self._store[session_id] = session
        return session

    def get(self, session_id: str) -> GuideSession | None:
        with self._lock:
            session = self._store.get(session_id)
            if session is None:
                return None
            if time.monotonic() - session.updated_at > self.ttl_seconds:
                del self._store[session_id]
                return None
            session.updated_at = time.monotonic()
            return session

    def delete(self, session_id: str) -> bool:
        with self._lock:
            if session_id in self._store:
                del self._store[session_id]
                return True
            return False

    def record_step(self, session_id: str, url: str, target_id: str, summary: str) -> int:
        now = time.monotonic()
        with self._lock:
            session = self._store.get(session_id)
            if session is None:
                raise KeyError(f"Session {session_id} not found")
            if time.monotonic() - session.updated_at > self.ttl_seconds:
                del self._store[session_id]
                raise KeyError(f"Session {session_id} expired")
            session.step_number += 1
            session.updated_at = now
            session.history.append(
                {
                    "url": url,
                    "target_id": target_id,
                    "summary": summary,
                }
            )
            if len(session.history) > 15:
                session.history.pop(0)
            prev = session.last_url_target
            curr = (url, target_id)
            if prev == curr:
                session.repeat_count += 1
            else:
                session.repeat_count = 0
            session.last_url_target = curr
            return session.step_number


session_store = SessionStore()
