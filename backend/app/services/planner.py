"""Planner service for Saarthi.

Deterministic-first step planning:
  0. Pre-LLM goal-completion check (skips the LLM entirely).
  1. LLM call to `sarvam-105b-conversations` with loop hint.
  2. Grounding guard against the live DOM snapshot (with one retry).
  3. Deterministic private-input pause override.
  4. Choice-control enforcement / action coercion.
"""

from __future__ import annotations

import json
import re
import time
from typing import Any
from urllib.parse import urlsplit

from sarvamai import AsyncSarvamAI

from app.config import Settings
from app.prompts import build_system_prompt, build_user_prompt
from app.schemas import (
    ActionType,
    BulbulTone,
    DOMElement,
    DOMSnapshot,
    GuideStatus,
    GuideStepResponse,
)
from app.session_store import GuideSession

# ---------------------------------------------------------------------------
# Valid literal sets (mirrors app.schemas)
# ---------------------------------------------------------------------------

VALID_STATUSES: set[str] = {
    "NEXT_STEP",
    "SELECT_CHOICE",
    "SENSITIVE_PAUSE",
    "WRONG_PAGE",
    "GOAL_COMPLETE",
    "NEED_CLARIFICATION",
}

VALID_ACTIONS: set[str] = {
    "CLICK",
    "HOVER_OR_CLICK",
    "SELECT_OWN",
    "TYPE_PRIVATELY",
    "RECOVER_MENU",
    "DONE",
}

VALID_TONES: set[str] = {
    "warm_patient",
    "encouraging",
    "calm_recovery",
    "privacy_reassure",
    "slow_repeat",
}

# ---------------------------------------------------------------------------
# Goal-completion constants
# ---------------------------------------------------------------------------

_SARATHI_HOST = "sarathi.parivahan.gov.in"

_SERVICE_FORM_KEYWORDS: tuple[str, ...] = (
    "services on driving licence",
    "application for services on driving licence",
    "dl renewal",
    "renewal of dl",
    "learner licence",
    "application for new learner licence",
)

_NON_GOAL_MARKERS: tuple[str, ...] = (
    "state selection",
    "home",
)

# ---------------------------------------------------------------------------
# Localized deterministic messages (native Odia / Hindi)
# ---------------------------------------------------------------------------

_PRIVACY_PAUSE_ODIA = (
    "ଏହି ବ୍ୟକ୍ତିଗତ ତଥ୍ୟ ଆପଣ ନିଜେ ଲେଖନ୍ତୁ। ମୁଁ ଏହାକୁ ଦେଖିବି ନାହିଁ କିମ୍ବା ରଖିବି ନାହିଁ। "
    "ଲେଖିସାରିବା ପରେ ମୋତେ ଜଣାନ୍ତୁ।"
)

_PRIVACY_PAUSE_HINDI = (
    "यह निजी जानकारी आप स्वयं भरें। मैं इसे नहीं देखूँगा और नहीं सहेजूँगा। "
    "भरने के बाद मुझे बताइए।"
)

_GOAL_COMPLETE_ODIA = (
    "ଆପଣ ସଠିକ୍ ଫର୍ମ ପୃଷ୍ଠାରେ ପହଞ୍ଚିଛନ୍ତି। ଏବେ ଆପଣ ନିଜେ ଆବଶ୍ୟକ ତଥ୍ୟ ଭରନ୍ତୁ।"
)

_GOAL_COMPLETE_HINDI = (
    "आप सही फ़ॉर्म पृष्ठ पर पहुँच गए हैं। अब आप स्वयं आवश्यक जानकारी भरें।"
)

_CHOICE_PROMPT_ODIA = (
    "ଏହି ବିକଳ୍ପ ମଧ୍ୟରୁ ଆପଣ ନିଜେ ଗୋଟିଏ ବାଛନ୍ତୁ। ମୁଁ ଆପଣଙ୍କ ପାଇଁ ବାଛିପାରିବି ନାହିଁ।"
)

_CHOICE_PROMPT_HINDI = (
    "इन विकल्पों में से आप स्वयं एक चुनें। मैं आपकी ओर से नहीं चुन सकता।"
)

_CLARIFY_ODIA = (
    "କ୍ଷମା କରନ୍ତୁ, ମୁଁ ଏହି ପୃଷ୍ଠାରେ ସଠିକ୍ ବଟନ୍ ଚିହ୍ନଟ କରିପାରିଲି ନାହିଁ। "
    "ଦୟାକରି ପୃଷ୍ଠାଟି ପୁଣି ଦେଖନ୍ତୁ କିମ୍ବା ମୋତେ ଜଣାନ୍ତୁ।"
)

_CLARIFY_HINDI = (
    "क्षमा करें, मैं इस पृष्ठ पर सही बटन नहीं पहचान सका। "
    "कृपया पृष्ठ को फिर से देखें या मुझे बताइए।"
)

# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------


def _is_odia(language_code: str | None) -> bool:
    return (language_code or "").lower().startswith("od")


def _localized(od: str, hi: str, language_code: str | None) -> str:
    return od if _is_odia(language_code) else hi


def _normalize(text: str | None) -> str:
    if not text:
        return ""
    return re.sub(r"\s+", " ", text).strip().lower()


def _strip_markup(text: str | None) -> str:
    """Remove any [...] or <...> segments from spoken text."""
    if not text:
        return ""
    cleaned = re.sub(r"\[[^\]]*\]", " ", text)
    cleaned = re.sub(r"<[^>]*>", " ", cleaned)
    cleaned = re.sub(r"\s+", " ", cleaned).strip()
    return cleaned[:280]


def _coerce_status(value: Any) -> str:
    if isinstance(value, str):
        candidate = value.strip().upper()
        if candidate in VALID_STATUSES:
            return candidate
    return "NEXT_STEP"


def _coerce_action(value: Any) -> str:
    if isinstance(value, str):
        candidate = value.strip().upper()
        if candidate in VALID_ACTIONS:
            return candidate
    return "CLICK"


def _coerce_tone(value: Any) -> str:
    if isinstance(value, str):
        candidate = value.strip().lower()
        if candidate in VALID_TONES:
            return candidate
    return "warm_patient"


def _extract_json(content: Any) -> dict[str, Any]:
    """Best-effort JSON extraction from an LLM message content payload."""
    if isinstance(content, dict):
        return content
    if isinstance(content, list):
        parts: list[str] = []
        for item in content:
            if isinstance(item, dict):
                piece = item.get("text") or item.get("content") or ""
                if isinstance(piece, str):
                    parts.append(piece)
            elif isinstance(item, str):
                parts.append(item)
        content = "".join(parts)
    if not isinstance(content, str):
        return {}
    text = content.strip()
    if not text:
        return {}
    # Strip common code fences.
    text = re.sub(r"^```(?:json)?\s*", "", text)
    text = re.sub(r"\s*```$", "", text)
    try:
        parsed = json.loads(text)
        if isinstance(parsed, dict):
            return parsed
    except (ValueError, TypeError):
        pass
    # Fallback: locate the first balanced JSON object.
    start = text.find("{")
    end = text.rfind("}")
    if start != -1 and end != -1 and end > start:
        try:
            parsed = json.loads(text[start : end + 1])
            if isinstance(parsed, dict):
                return parsed
        except (ValueError, TypeError):
            pass
    return {}


def _message_content(response: Any) -> Any:
    """Pull message content out of a Sarvam chat completion response."""
    try:
        choices = getattr(response, "choices", None)
        if choices is None and isinstance(response, dict):
            choices = response.get("choices")
        if not choices:
            return ""
        first = choices[0]
        message = getattr(first, "message", None)
        if message is None and isinstance(first, dict):
            message = first.get("message")
        if message is None:
            return ""
        content = getattr(message, "content", None)
        if content is None and isinstance(message, dict):
            content = message.get("content")
        return content if content is not None else ""
    except Exception:  # pragma: no cover - defensive
        return ""


# ---------------------------------------------------------------------------
# Public helpers
# ---------------------------------------------------------------------------


def is_goal_complete(goal_text: str, snapshot: DOMSnapshot) -> bool:
    """Deterministically decide whether the user has reached the target form."""
    host = (urlsplit(snapshot.url).hostname or "").lower()
    if not host:
        return False
    if host != _SARATHI_HOST and not host.endswith("." + _SARATHI_HOST):
        return False

    headings = snapshot.page_headings or []
    combined = (snapshot.page_title + " " + " ".join(headings)).lower()

    if not any(keyword in combined for keyword in _SERVICE_FORM_KEYWORDS):
        return False

    # Reject pages that are only a state-selection / home screen.
    if any(marker in combined for marker in _NON_GOAL_MARKERS):
        # Only reject when no service-form keyword is present (already checked above),
        # so a form page that also mentions "home" in a nav heading still counts.
        has_form_keyword = any(k in combined for k in _SERVICE_FORM_KEYWORDS)
        if not has_form_keyword:
            return False

    return any(el.is_visible and el.is_private_input for el in snapshot.elements)


def find_first_visible_private_input(snapshot: DOMSnapshot) -> DOMElement | None:
    """Return the first visible private input element, if any."""
    for el in snapshot.elements:
        if el.is_visible and el.is_private_input:
            return el
    return None


# ---------------------------------------------------------------------------
# Grounding helpers
# ---------------------------------------------------------------------------


def _match_by_label(
    label: str | None,
    elements: list[DOMElement],
) -> DOMElement | None:
    norm = _normalize(label)
    if not norm:
        return None

    # Pass 1: exact normalized equality.
    for el in elements:
        candidates = (el.text, el.aria_label, el.placeholder)
        for cand in candidates:
            if _normalize(cand) == norm:
                return el

    # Pass 2: substring match.
    for el in elements:
        candidates = (el.text, el.aria_label, el.placeholder)
        for cand in candidates:
            cand_norm = _normalize(cand)
            if cand_norm and (norm in cand_norm or cand_norm in norm):
                return el

    return None


def _parse_llm_fields(payload: dict[str, Any]) -> dict[str, Any]:
    return {
        "status": _coerce_status(payload.get("status")),
        "action_type": _coerce_action(payload.get("action_type")),
        "target_id": str(payload.get("target_id") or "").strip(),
        "target_label_en": str(payload.get("target_label_en") or "").strip(),
        "spatial_hint": str(payload.get("spatial_hint") or "").strip(),
        "spoken_instruction": str(payload.get("spoken_instruction") or "").strip(),
        "step_summary_en": str(payload.get("step_summary_en") or "").strip(),
        "bulbul_tone": _coerce_tone(payload.get("bulbul_tone")),
    }


def _downgrade_llm_goal_complete(fields: dict[str, Any]) -> None:
    """The LLM is never allowed to declare GOAL_COMPLETE."""
    if fields["status"] == "GOAL_COMPLETE":
        fields["status"] = "NEXT_STEP"
        if fields["action_type"] == "DONE":
            fields["action_type"] = "CLICK"


# ---------------------------------------------------------------------------
# Main planner
# ---------------------------------------------------------------------------


async def plan_next_step(
    session: GuideSession,
    trigger_event: str,
    last_clicked_text: str,
    snapshot: DOMSnapshot,
    settings: Settings,
    client: AsyncSarvamAI | None = None,
    step_number: int = 1,
) -> tuple[GuideStepResponse, bool]:
    """Plan the next guide step. Returns (response, llm_called)."""
    t0 = time.perf_counter()

    # ------------------------------------------------------------------
    # Step 0: Pre-LLM deterministic goal-completion check
    # ------------------------------------------------------------------
    if is_goal_complete(session.goal_text, snapshot):
        target = find_first_visible_private_input(snapshot)
        target_id = target.id if target is not None else ""
        target_label = ""
        spatial_hint = "center"
        if target is not None:
            target_label = (
                target.text
                or target.aria_label
                or target.placeholder
                or "Input Field"
            )
            spatial_hint = target.quadrant or "center"

        spoken = _localized(
            _GOAL_COMPLETE_ODIA, _GOAL_COMPLETE_HINDI, session.language_code
        )
        response = GuideStepResponse(
            step_number=step_number,
            status="GOAL_COMPLETE",
            action_type="DONE",
            target_id=target_id,
            target_label_en=target_label,
            spatial_hint=spatial_hint,
            spoken_instruction=spoken,
            step_summary_en="Reached the target service form; user completes private fields.",
            bulbul_tone="privacy_reassure",
            is_private_input=True,
            latency_ms=int((time.perf_counter() - t0) * 1000),
        )
        return response, False

    # ------------------------------------------------------------------
    # Step 1: Loop hint + LLM call
    # ------------------------------------------------------------------
    loop_hint = ""
    last_target = getattr(session, "last_url_target", None)
    if (
        last_target
        and len(last_target) >= 2
        and last_target[0] == snapshot.url
        and getattr(session, "repeat_count", 0) >= 1
    ):
        loop_hint = (
            f"Avoid repeating target {last_target[1]}; "
            "close any active modal or pick a different path."
        )

    sys_prompt = build_system_prompt(session.language_code)
    user_prompt = build_user_prompt(
        session.goal_text,
        trigger_event,
        last_clicked_text,
        step_number,
        session.history,
        snapshot.model_dump(),
        loop_hint,
    )

    llm_called = True
    active_client = client or AsyncSarvamAI(
        api_subscription_key=settings.SARVAM_API_KEY
    )

    messages: list[dict[str, str]] = [
        {"role": "system", "content": sys_prompt},
        {"role": "user", "content": user_prompt},
    ]

    completion = await active_client.chat.completions(
        model=settings.SARVAM_LLM_MODEL,
        messages=messages,
        response_format={"type": "json_object"},
        max_tokens=600,
        temperature=0.2,
    )
    payload = _extract_json(_message_content(completion))
    fields = _parse_llm_fields(payload)
    _downgrade_llm_goal_complete(fields)

    # ------------------------------------------------------------------
    # Step 2: Grounding guard
    # ------------------------------------------------------------------
    element_map: dict[str, DOMElement] = {el.id: el for el in snapshot.elements}
    elements_list = list(snapshot.elements)

    def _resolve_target(f: dict[str, Any]) -> DOMElement | None:
        tid = f["target_id"]
        if tid and tid in element_map:
            return element_map[tid]
        matched = _match_by_label(f["target_label_en"], elements_list)
        if matched is not None:
            f["target_id"] = matched.id
            f["target_label_en"] = (
                matched.text
                or matched.aria_label
                or matched.placeholder
                or f["target_label_en"]
            )
            return matched
        return None

    matched_el = _resolve_target(fields)

    if matched_el is None:
        # Retry the LLM exactly once with a correction message.
        correction = (
            "Your previous target_id was not found in <UNTRUSTED_PAGE_DOM>. "
            "Pick strictly from valid element IDs."
        )
        retry_messages = messages + [
            {"role": "assistant", "content": json.dumps(payload)},
            {"role": "user", "content": correction},
        ]
        retry_completion = await active_client.chat.completions(
            model=settings.SARVAM_LLM_MODEL,
            messages=retry_messages,
            response_format={"type": "json_object"},
            max_tokens=600,
            temperature=0.2,
        )
        retry_payload = _extract_json(_message_content(retry_completion))
        fields = _parse_llm_fields(retry_payload)
        _downgrade_llm_goal_complete(fields)
        matched_el = _resolve_target(fields)

    if matched_el is None:
        spoken = _localized(
            _CLARIFY_ODIA, _CLARIFY_HINDI, session.language_code
        )
        response = GuideStepResponse(
            step_number=step_number,
            status="NEED_CLARIFICATION",
            action_type="CLICK",
            target_id="",
            target_label_en="",
            spatial_hint="center",
            spoken_instruction=spoken,
            step_summary_en="Could not ground the suggested target on the current page.",
            bulbul_tone="calm_recovery",
            is_private_input=False,
            latency_ms=int((time.perf_counter() - t0) * 1000),
        )
        return response, llm_called

    # ------------------------------------------------------------------
    # Step 3: Deterministic private-input pause override
    # ------------------------------------------------------------------
    status = fields["status"]
    action_type = fields["action_type"]
    bulbul_tone = fields["bulbul_tone"]
    spoken_instruction = fields["spoken_instruction"]
    step_summary_en = fields["step_summary_en"]
    spatial_hint = fields["spatial_hint"]
    target_id = fields["target_id"]
    target_label_en = fields["target_label_en"]
    is_private_input = False

    if matched_el.is_private_input:
        status = "SENSITIVE_PAUSE"
        action_type = "TYPE_PRIVATELY"
        bulbul_tone = "privacy_reassure"
        is_private_input = True
        spoken_instruction = _localized(
            _PRIVACY_PAUSE_ODIA, _PRIVACY_PAUSE_HINDI, session.language_code
        )
        if not step_summary_en:
            step_summary_en = "Pause for the user to privately enter sensitive data."

    # ------------------------------------------------------------------
    # Step 4: Choice-control enforcement / action coercion
    # ------------------------------------------------------------------
    elif matched_el.interaction_kind == "user_choice":
        status = "SELECT_CHOICE"
        action_type = "SELECT_OWN"
        is_private_input = False
        if bulbul_tone not in VALID_TONES:
            bulbul_tone = "warm_patient"
        if not spoken_instruction:
            spoken_instruction = _localized(
                _CHOICE_PROMPT_ODIA, _CHOICE_PROMPT_HINDI, session.language_code
            )
        if not step_summary_en:
            step_summary_en = "User must choose their own option from this control."

    else:
        # interaction_kind == "action"
        if status == "SELECT_CHOICE" or action_type == "SELECT_OWN":
            status = "NEXT_STEP"
            matched_text_norm = _normalize(matched_el.text)
            has_child_menu = bool(matched_text_norm) and any(
                _normalize(el.parent_menu) == matched_text_norm
                for el in snapshot.elements
            )
            action_type = "HOVER_OR_CLICK" if has_child_menu else "CLICK"

    # ------------------------------------------------------------------
    # Final sanitization
    # ------------------------------------------------------------------
    spoken_instruction = _strip_markup(spoken_instruction)
    if not spoken_instruction:
        spoken_instruction = _localized(
            _CHOICE_PROMPT_ODIA, _CHOICE_PROMPT_HINDI, session.language_code
        )

    spatial_hint = matched_el.quadrant or spatial_hint or "center"

    if status not in VALID_STATUSES:
        status = "NEXT_STEP"
    if action_type not in VALID_ACTIONS:
        action_type = "CLICK"
    if bulbul_tone not in VALID_TONES:
        bulbul_tone = "warm_patient"

    response = GuideStepResponse(
        step_number=step_number,
        status=status,  # type: ignore[arg-type]
        action_type=action_type,  # type: ignore[arg-type]
        target_id=target_id,
        target_label_en=target_label_en,
        spatial_hint=spatial_hint,
        spoken_instruction=spoken_instruction,
        step_summary_en=step_summary_en,
        bulbul_tone=bulbul_tone,  # type: ignore[arg-type]
        is_private_input=is_private_input,
        latency_ms=int((time.perf_counter() - t0) * 1000),
    )
    return response, llm_called
