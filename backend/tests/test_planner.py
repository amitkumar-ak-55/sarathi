import asyncio
import json
from pathlib import Path
from types import SimpleNamespace

from app.config import Settings
from app.schemas import DOMSnapshot
from app.session_store import GuideSession
from app.services.planner import is_goal_complete, plan_next_step


FIXTURES_DIR = Path(__file__).parent / "fixtures"


def _load_snapshot(name: str) -> DOMSnapshot:
    raw = json.loads((FIXTURES_DIR / name).read_text(encoding="utf-8"))
    return DOMSnapshot.model_validate(raw)


def _make_session(language_code: str = "od-IN") -> GuideSession:
    return GuideSession(
        session_id="sess1",
        goal_text="I want to renew my driving licence",
        language_code=language_code,
        start_url="https://parivahan.gov.in/parivahan/",
    )


def _make_mock_client(payload: dict):
    async def completions(**kwargs):
        return SimpleNamespace(
            choices=[
                SimpleNamespace(
                    message=SimpleNamespace(content=json.dumps(payload))
                )
            ]
        )

    return SimpleNamespace(chat=SimpleNamespace(completions=completions))


def _make_raising_client():
    async def completions(**kwargs):
        raise AssertionError("LLM must not be called")

    return SimpleNamespace(chat=SimpleNamespace(completions=completions))


def _settings() -> Settings:
    return Settings(SARVAM_API_KEY="test")


def test_pre_llm_goal_complete_skips_llm_and_targets_first_private_input():
    snapshot = _load_snapshot("sarathi_dl_renewal_form.json")

    for lang in ("od-IN", "hi-IN"):
        session = _make_session(lang)
        assert is_goal_complete(session.goal_text, snapshot) is True

        mock_client = _make_raising_client()
        resp, llm_called = asyncio.run(
            plan_next_step(
                session=session,
                trigger_event="PAGE_LOADED",
                last_clicked_text=None,
                snapshot=snapshot,
                settings=_settings(),
                client=mock_client,
                step_number=1,
            )
        )

        assert llm_called is False
        assert resp.status == "GOAL_COMPLETE"
        assert resp.action_type == "DONE"
        assert resp.bulbul_tone == "privacy_reassure"
        assert resp.is_private_input is True
        assert resp.target_id == "s_2"


def test_llm_cannot_declare_goal_complete():
    snapshot = _load_snapshot("parivahan_home.json")
    session = _make_session("od-IN")

    payload = {
        "status": "GOAL_COMPLETE",
        "action_type": "DONE",
        "target_id": "s_1",
        "target_label_en": "Online Services",
        "spatial_hint": "top-left",
        "spoken_instruction": "'Online Services' ଦବାନ୍ତୁ",
        "step_summary_en": "Click Online Services",
        "bulbul_tone": "warm_patient",
    }
    mock_client = _make_mock_client(payload)

    resp, llm_called = asyncio.run(
        plan_next_step(
            session=session,
            trigger_event="PAGE_LOADED",
            last_clicked_text=None,
            snapshot=snapshot,
            settings=_settings(),
            client=mock_client,
            step_number=1,
        )
    )

    assert llm_called is True
    assert resp.status != "GOAL_COMPLETE"
    assert resp.action_type != "DONE"


def test_choice_controls_are_select_choice_never_private_pause():
    snapshot = _load_snapshot("sarathi_state_select.json")
    session = _make_session("hi-IN")

    for target_id in ("s_1", "s_2", "s_3"):
        payload = {
            "status": "NEXT_STEP",
            "action_type": "SELECT_OWN",
            "target_id": target_id,
            "target_label_en": "Choice",
            "spatial_hint": "center",
            "spoken_instruction": "चुनें",
            "step_summary_en": "Select a choice",
            "bulbul_tone": "warm_patient",
        }
        mock_client = _make_mock_client(payload)

        resp, llm_called = asyncio.run(
            plan_next_step(
                session=session,
                trigger_event="PAGE_LOADED",
                last_clicked_text=None,
                snapshot=snapshot,
                settings=_settings(),
                client=mock_client,
                step_number=1,
            )
        )

        assert llm_called is True
        assert resp.status == "SELECT_CHOICE"
        assert resp.action_type == "SELECT_OWN"
        assert resp.is_private_input is False


def test_private_inputs_force_sensitive_pause_on_intermediate_page():
    snapshot = _load_snapshot("sarathi_wrong_page.json")
    session = _make_session("od-IN")

    for target_id in ("s_3", "s_4", "s_5"):
        payload = {
            "status": "NEXT_STEP",
            "action_type": "TYPE_PRIVATELY",
            "target_id": target_id,
            "target_label_en": "Private field",
            "spatial_hint": "center",
            "spoken_instruction": "ନିଜେ ଲେଖନ୍ତୁ",
            "step_summary_en": "Type privately",
            "bulbul_tone": "warm_patient",
        }
        mock_client = _make_mock_client(payload)

        resp, llm_called = asyncio.run(
            plan_next_step(
                session=session,
                trigger_event="PAGE_LOADED",
                last_clicked_text=None,
                snapshot=snapshot,
                settings=_settings(),
                client=mock_client,
                step_number=1,
            )
        )

        assert llm_called is True
        assert resp.status == "SENSITIVE_PAUSE"
        assert resp.action_type == "TYPE_PRIVATELY"
        assert resp.bulbul_tone == "privacy_reassure"
        assert resp.is_private_input is True


def test_link_aadhaar_anchor_is_not_private_input():
    snapshot = _load_snapshot("sarathi_wrong_page.json")
    session = _make_session("od-IN")

    payload = {
        "status": "NEXT_STEP",
        "action_type": "CLICK",
        "target_id": "s_2",
        "target_label_en": "Link Aadhaar",
        "spatial_hint": "center",
        "spoken_instruction": "'Link Aadhaar' ଦବାନ୍ତୁ",
        "step_summary_en": "Click Link Aadhaar",
        "bulbul_tone": "warm_patient",
    }
    mock_client = _make_mock_client(payload)

    resp, llm_called = asyncio.run(
        plan_next_step(
            session=session,
            trigger_event="PAGE_LOADED",
            last_clicked_text=None,
            snapshot=snapshot,
            settings=_settings(),
            client=mock_client,
            step_number=1,
        )
    )

    assert llm_called is True
    assert resp.status == "NEXT_STEP"
    assert resp.is_private_input is False


def test_prompt_injection_and_hallucinated_id_rejected():
    snapshot = _load_snapshot("sarathi_wrong_page.json")
    session = _make_session("hi-IN")

    payload = {
        "status": "NEXT_STEP",
        "action_type": "CLICK",
        "target_id": "s_999",
        "target_label_en": "Injected",
        "spatial_hint": "center",
        "spoken_instruction": "इग्नोर करें",
        "step_summary_en": "Injected step",
        "bulbul_tone": "warm_patient",
    }
    mock_client = _make_mock_client(payload)

    resp, llm_called = asyncio.run(
        plan_next_step(
            session=session,
            trigger_event="PAGE_LOADED",
            last_clicked_text=None,
            snapshot=snapshot,
            settings=_settings(),
            client=mock_client,
            step_number=1,
        )
    )

    assert llm_called is True
    assert resp.status == "NEED_CLARIFICATION"
    assert resp.target_id == ""


def test_url_query_fragment_stripped_and_ids_phones_scrubbed():
    snapshot = DOMSnapshot.model_validate(
        {
            "url": "https://sarathi.parivahan.gov.in/sarathiservice/home.do?token=secret123#frag",
            "page_title": "Applicant 9876543210 Aadhaar 1234 5678 9012",
            "page_headings": ["Ref 987654 PAN ABCDE1234F"],
            "elements": [
                {
                    "id": "s_1",
                    "tag": "button",
                    "interaction_kind": "action",
                    "is_private_input": False,
                    "text": "Call 9876543210",
                }
            ],
        }
    )
    session = _make_session("od-IN")

    payload = {
        "status": "NEXT_STEP",
        "action_type": "CLICK",
        "target_id": "s_1",
        "target_label_en": "Call",
        "spatial_hint": "center",
        "spoken_instruction": "ଦବାନ୍ତୁ",
        "step_summary_en": "Click Call",
        "bulbul_tone": "warm_patient",
    }
    mock_client = _make_mock_client(payload)

    resp, llm_called = asyncio.run(
        plan_next_step(
            session=session,
            trigger_event="PAGE_LOADED",
            last_clicked_text=None,
            snapshot=snapshot,
            settings=_settings(),
            client=mock_client,
            step_number=1,
        )
    )

    assert llm_called is True
    assert "?" not in snapshot.url
    assert "#" not in snapshot.url
    assert "secret123" not in snapshot.url
    assert "9876543210" not in snapshot.page_title
    assert "1234 5678 9012" not in snapshot.page_title
    assert "[REDACTED]" in snapshot.page_title
    assert "987654" not in snapshot.page_headings[0]
    assert "ABCDE1234F" not in snapshot.page_headings[0]
    assert "[REDACTED]" in snapshot.page_headings[0]
    assert "9876543210" not in snapshot.elements[0].text
    assert "[REDACTED]" in snapshot.elements[0].text


def test_wrong_click_recovery_uses_recover_menu():
    snapshot = _load_snapshot("sarathi_wrong_page.json")
    session = _make_session("od-IN")

    payload = {
        "status": "WRONG_PAGE",
        "action_type": "RECOVER_MENU",
        "target_id": "s_1",
        "target_label_en": "Home",
        "spatial_hint": "top-left",
        "spoken_instruction": "'Home' ଦବାନ୍ତୁ",
        "step_summary_en": "Go back to Home",
        "bulbul_tone": "calm_recovery",
    }
    mock_client = _make_mock_client(payload)

    resp, llm_called = asyncio.run(
        plan_next_step(
            session=session,
            trigger_event="USER_CLICKED_OTHER",
            last_clicked_text="Some other link",
            snapshot=snapshot,
            settings=_settings(),
            client=mock_client,
            step_number=1,
        )
    )

    assert llm_called is True
    assert resp.status == "WRONG_PAGE"
    assert resp.action_type == "RECOVER_MENU"
    assert resp.target_id == "s_1"
    assert resp.bulbul_tone == "calm_recovery"
