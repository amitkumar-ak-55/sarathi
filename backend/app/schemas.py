import re
from typing import Any, Literal
from urllib.parse import urlsplit

from pydantic import BaseModel, Field, ValidationInfo, field_validator

LanguageCode = Literal["od-IN", "hi-IN"]
InteractionKind = Literal["action", "user_choice", "private_text_input"]
GuideStatus = Literal["NEXT_STEP", "SELECT_CHOICE", "SENSITIVE_PAUSE", "WRONG_PAGE", "GOAL_COMPLETE", "NEED_CLARIFICATION"]
ActionType = Literal["CLICK", "HOVER_OR_CLICK", "SELECT_OWN", "TYPE_PRIVATELY", "RECOVER_MENU", "DONE"]
BulbulTone = Literal["warm_patient", "encouraging", "calm_recovery", "privacy_reassure", "slow_repeat"]


def scrub_sensitive_text(value: str) -> str:
    if not isinstance(value, str):
        return str(value)
    pattern = re.compile(
        r"\b\d{4}[\s-]?\d{4}[\s-]?\d{4}\b|"
        r"\b\d{12}\b|"
        r"\b(?:\+?91[\s-]?)?[6-9]\d{9}\b|"
        r"\b[A-Z]{5}\d{4}[A-Z]\b|"
        r"\b\d{6,}\b"
    )
    return pattern.sub("[REDACTED]", value)


class DOMElement(BaseModel):
    id: str
    tag: str
    interaction_kind: InteractionKind
    is_private_input: bool
    is_visible: bool = True
    text: str = Field(default="", max_length=120)
    aria_label: str = Field(default="", max_length=120)
    placeholder: str = Field(default="", max_length=120)
    input_type: str = ""
    context_hint: str = Field(default="", max_length=80)
    parent_menu: str = Field(default="", max_length=80)
    quadrant: str = "center"

    @field_validator("text", "aria_label", "placeholder", "context_hint", "parent_menu", mode="before")
    @classmethod
    def scrub_and_truncate(cls, v: Any, info: ValidationInfo) -> str:
        scrubbed = scrub_sensitive_text(v)
        if info.field_name in ("text", "aria_label", "placeholder"):
            max_len = 120
        else:
            max_len = 80
        if len(scrubbed) > max_len:
            scrubbed = scrubbed[:max_len]
        return scrubbed


class DOMSnapshot(BaseModel):
    url: str

    @field_validator("url")
    @classmethod
    def parse_url(cls, v: Any, info: ValidationInfo) -> str:
        parsed = urlsplit(str(v))
        if parsed.scheme not in ("http", "https"):
            raise ValueError("URL must use http or https scheme")
        if not parsed.netloc:
            raise ValueError("URL must have a non-empty netloc")
        cleaned = f"{parsed.scheme}://{parsed.netloc}{parsed.path}"
        return cleaned

    page_title: str = Field(default="", max_length=200)
    page_headings: list[str] = Field(default_factory=list, max_length=5)
    has_active_modal: bool = False
    elements: list[DOMElement] = Field(default_factory=list, max_length=120)

    @field_validator("page_title", "page_headings", mode="before")
    @classmethod
    def scrub_page_title_and_headings(cls, v: Any, info: ValidationInfo) -> Any:
        if info.field_name == "page_title":
            value = scrub_sensitive_text(v)
            if len(value) > 200:
                value = value[:200]
            return value
        if isinstance(v, list):
            return [scrub_sensitive_text(item) for item in v]
        return v


class SessionCreateRequest(BaseModel):
    goal_text: str = Field(..., min_length=1, max_length=500)
    language_code: LanguageCode = "od-IN"
    start_url: str = ""


class SessionCreateResponse(BaseModel):
    session_id: str
    language_code: LanguageCode


class STTTranscribeResponse(BaseModel):
    transcript: str
    detected_language_code: str
    latency_ms: int


class GuideNextStepRequest(BaseModel):
    session_id: str
    trigger_event: str = "USER_SPOKE_GOAL"
    last_clicked_text: str = ""
    dom_snapshot: DOMSnapshot


class GuideStepResponse(BaseModel):
    step_number: int
    status: GuideStatus
    action_type: ActionType
    target_id: str
    target_label_en: str
    spatial_hint: str
    spoken_instruction: str
    step_summary_en: str
    bulbul_tone: BulbulTone
    is_private_input: bool
    latency_ms: int


class TTSSpeakRequest(BaseModel):
    text: str = Field(..., min_length=1, max_length=400)
    language_code: LanguageCode = "od-IN"
    bulbul_tone: BulbulTone = "warm_patient"
    pace_override: float | None = Field(default=None, ge=0.5, le=2.0)


class HealthResponse(BaseModel):
    status: str
    stt_model: str
    planner_model: str
    tts_model: str
    daily_budget_remaining_pct: float
