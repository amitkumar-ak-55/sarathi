import json
import pytest
from pathlib import Path
from types import SimpleNamespace
from fastapi.testclient import TestClient

from app.main import app
from app.config import get_settings
from app.guardrails import budget_breaker, limiter
from app.session_store import session_store

# Mock Sarvam AI Implementation
class FakeAsyncSarvamAI:
    def __init__(self, *args, **kwargs):
        # Mock speech_to_text as a SimpleNamespace with a transcribe method
        self.speech_to_text = SimpleNamespace(
            transcribe=self._mock_transcribe
        )
        # Mock chat as a SimpleNamespace with a completions method
        self.chat = SimpleNamespace(
            completions=self._mock_chat_completions
        )
        # Mock text_to_speech as a SimpleNamespace with a convert_stream method
        self.text_to_speech = SimpleNamespace(
            convert_stream=self._mock_tts_stream
        )

    async def _mock_transcribe(self, **kwargs):
        return SimpleNamespace(transcript="DL renew", language_code="od-IN")

    async def _mock_chat_completions(self, messages, **kwargs):
        user_prompt = messages[-1]["content"]
        
        if "USER_CLICKED_OTHER" in user_prompt:
            # LLM picks s_3 (txtCaptcha), but backend should override to SENSITIVE_PAUSE
            content = {
                "status": "NEXT_STEP",
                "action_type": "CLICK",
                "target_id": "s_3",
                "target_label_en": "Captcha",
                "spatial_hint": "center",
                "spoken_instruction": "Please type the captcha",
                "step_summary_en": "Type Captcha",
                "bulbul_tone": "warm_patient"
            }
        elif "USER_DONE_TYPING" in user_prompt:
            content = {
                "status": "WRONG_PAGE",
                "action_type": "RECOVER_MENU",
                "target_id": "s_1",
                "target_label_en": "Home",
                "spatial_hint": "top-left",
                "spoken_instruction": "'Home' ଦବାନ୍ତୁ",
                "step_summary_en": "Recover via Home",
                "bulbul_tone": "calm_recovery"
            }
        else:
            # Default: parivahan_home
            content = {
                "status": "NEXT_STEP",
                "action_type": "CLICK",
                "target_id": "s_1",
                "target_label_en": "Online Services",
                "spatial_hint": "top-left",
                "spoken_instruction": "'Online Services' ଦବାନ୍ତୁ",
                "step_summary_en": "Click Online Services",
                "bulbul_tone": "warm_patient"
            }
        
        return SimpleNamespace(
            choices=[SimpleNamespace(message=SimpleNamespace(content=json.dumps(content)))]
        )

    def _mock_tts_stream(self, **kwargs):
        async def _gen():
            yield b"FAKE_MP3_BYTES"
        return _gen()

@pytest.fixture(autouse=True)
def setup_e2e_env(monkeypatch):
    # Reset guardrails and store
    budget_breaker.reset()
    session_store._store.clear()
    limiter.enabled = False
    
    # Monkeypatch all SarvamAI instances across services
    monkeypatch.setattr("app.services.stt.AsyncSarvamAI", FakeAsyncSarvamAI)
    monkeypatch.setattr("app.services.planner.AsyncSarvamAI", FakeAsyncSarvamAI)
    monkeypatch.setattr("app.services.tts.AsyncSarvamAI", FakeAsyncSarvamAI)

@pytest.fixture
def client():
    return TestClient(app)

@pytest.fixture
def fixtures_path():
    return Path(__file__).parent / "fixtures"

def test_full_e2e_guide_flow_with_sensitive_pause_done_typing_and_goal_complete(client, fixtures_path):
    # 1. Health Check
    resp = client.get("/api/v1/health")
    assert resp.status_code == 200
    data = resp.json()
    assert data["planner_model"] == "sarvam-105b-conversations"
    assert data["daily_budget_remaining_pct"] == 100.0

    # 2. STT Transcription
    resp = client.post(
        "/api/v1/stt/transcribe",
        files={"audio": ("test.webm", b"WEBM", "audio/webm")},
        data={"language_code": "od-IN"}
    )
    assert resp.status_code == 200
    assert resp.json()["transcript"] == "DL renew"

    # 3. Session Creation
    resp = client.post(
        "/api/v1/session",
        json={"goal_text": "DL renew", "language_code": "od-IN", "start_url": "https://parivahan.gov.in/parivahan/"}
    )
    assert resp.status_code == 200
    session_id = resp.json()["session_id"]

    # 4. Step 1: Normal Flow (parivahan_home)
    with open(fixtures_path / "parivahan_home.json") as f:
        dom_home = json.load(f)
    
    resp = client.post(
        "/api/v1/guide/next-step",
        json={"session_id": session_id, "trigger_event": "PAGE_LOADED", "last_clicked_text": "", "dom_snapshot": dom_home}
    )
    assert resp.status_code == 200
    data = resp.json()
    assert data["status"] == "NEXT_STEP"
    assert data["target_id"] == "s_1"

    # 5. Step 2: Sensitive Pause (USER_CLICKED_OTHER -> s_3 txtCaptcha)
    with open(fixtures_path / "sarathi_wrong_page.json") as f:
        dom_wrong = json.load(f)
    
    resp = client.post(
        "/api/v1/guide/next-step",
        json={"session_id": session_id, "trigger_event": "USER_CLICKED_OTHER", "last_clicked_text": "Something else", "dom_snapshot": dom_wrong}
    )
    assert resp.status_code == 200
    data = resp.json()
    # Backend must override to SENSITIVE_PAUSE because s_3 is private
    assert data["status"] == "SENSITIVE_PAUSE"
    assert data["action_type"] == "TYPE_PRIVATELY"

    # 6. Step 3: Recovery (USER_DONE_TYPING -> s_1 Home)
    resp = client.post(
        "/api/v1/guide/next-step",
        json={"session_id": session_id, "trigger_event": "USER_DONE_TYPING", "last_clicked_text": "", "dom_snapshot": dom_wrong}
    )
    assert resp.status_code == 200
    data = resp.json()
    assert data["status"] == "WRONG_PAGE"
    assert data["action_type"] == "RECOVER_MENU"

    # 7. Step 4: Goal Complete (sarathi_dl_renewal_form)
    with open(fixtures_path / "sarathi_dl_renewal_form.json") as f:
        dom_final = json.load(f)
    
    llm_calls_before = budget_breaker.llm_calls
    resp = client.post(
        "/api/v1/guide/next-step",
        json={"session_id": session_id, "trigger_event": "PAGE_LOADED", "last_clicked_text": "", "dom_snapshot": dom_final}
    )
    assert resp.status_code == 200
    data = resp.json()
    assert data["status"] == "GOAL_COMPLETE"
    assert data["target_id"] == "s_2"
    # Budget breaker should NOT increment because goal completion is detected via DOM before LLM call
    assert budget_breaker.llm_calls == llm_calls_before

    # 8. TTS Synthesis
    resp = client.post(
        "/api/v1/tts/speak",
        json={"text": "Click 'Online Services'", "language_code": "od-IN", "bulbul_tone": "warm_patient"}
    )
    assert resp.status_code == 200
    assert resp.headers["content-type"].startswith("audio/mpeg")
    assert "X-TTS-Model" in resp.headers
    assert "X-TTS-Fallback" in resp.headers

    # 9. Session Deletion & 404
    resp = client.delete(f"/api/v1/session/{session_id}")
    assert resp.status_code == 200
    
    resp = client.post(
        "/api/v1/guide/next-step",
        json={"session_id": session_id, "trigger_event": "PAGE_LOADED", "last_clicked_text": "", "dom_snapshot": dom_home}
    )
    assert resp.status_code == 404

def test_payload_bounds_and_daily_cap_503(client):
    # TTS length bound (401 chars)
    long_text = "a" * 401
    resp = client.post(
        "/api/v1/tts/speak",
        json={"text": long_text, "language_code": "od-IN", "bulbul_tone": "warm_patient"}
    )
    assert resp.status_code == 422

    # DOM element bound (121 elements)
    large_dom = {
        "url": "https://parivahan.gov.in/parivahan/",
        "elements": [{"id": f"s_{i}", "tag": "a", "interaction_kind": "action", "is_private_input": False, "text": "Link"} for i in range(121)]
    }
    resp = client.post(
        "/api/v1/guide/next-step",
        json={"session_id": "any", "trigger_event": "PAGE_LOADED", "last_clicked_text": "", "dom_snapshot": large_dom}
    )
    assert resp.status_code == 422

    # STT file size bound (> 3MB)
    large_audio = b"0" * (3 * 1024 * 1024 + 1)
    resp = client.post(
        "/api/v1/stt/transcribe",
        files={"audio": ("large.webm", large_audio, "audio/webm")},
        data={"language_code": "od-IN"}
    )
    assert resp.status_code == 413

    # Daily Cap 503
    settings = get_settings()
    budget_breaker.stt_calls = settings.DAILY_MAX_STT_CALLS
    resp = client.post(
        "/api/v1/stt/transcribe",
        files={"audio": ("test.webm", b"WEBM", "audio/webm")},
        data={"language_code": "od-IN"}
    )
    assert resp.status_code == 503
    assert resp.json()["error"] == "daily_demo_cap_reached"
