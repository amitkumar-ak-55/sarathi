# SAARTHI — Detailed Execution Plan (`PLAN.md`)

> Written so any coding agent (including medium/low-effort sessions) can execute one clean slice at a time without guessing API signatures or breaking safety rules.

---

## 0. Mandatory Agent Briefing (Read Before Every Slice)

1. **Source of truth priority:** `AGENTS.md` > `PLAN.md` > `SPEC.md`. Always read `NOTES.md` before coding Phase 1 or Phase 2.
2. **Never guess Sarvam SDK signatures** (`sarvamai==0.1.52`, installed; skills in `.agents/skills/`):
   - **Client:** `from sarvamai import AsyncSarvamAI` (load `backend/.env` first with `dotenv.load_dotenv()`, pass `api_subscription_key=os.environ["SARVAM_API_KEY"]`).
   - **STT (`saaras:v4`):** `await client.speech_to_text.transcribe(file=(filename, raw_bytes, mime), model="saaras:v4", mode="transcribe", language_code=language_code, input_audio_codec="webm", keyterms=[...])` (`keyterms`: max 50 terms, max 64 chars each; REST max 30s).
   - **LLM (`sarvam-105b-conversations`):** `await client.chat.completions(model=settings.SARVAM_LLM_MODEL, messages=[...], response_format={"type": "json_object"}, max_tokens=600, temperature=0.2)`. Use ONLY `"system"`, `"user"`, `"assistant"` roles (never `"developer"`). If switching to `sarvam-105b`, pass `reasoning_effort="none"` and check `content` is not `None`.
   - **TTS (`bulbul:v4-pro` -> `bulbul:v4-flash`):** `client.text_to_speech.convert_stream(...)` uses **`language_code=`** (NOT `target_language_code`, which is WebSocket-only). `speaker` must be a v4 persona ID (`voice_language_style`, e.g., `aparna_hi_customer`); never pass v3 short names (`shubh`, `priya`) to v4 models. Valid ranges: `pace` `0.5–2.0`, `pitch` `-0.5–0.5`, `loudness` `0.1–2.5`, `temperature` `0.01–1.0`, streaming `speech_sample_rate` in `{8000, 16000, 22050, 24000}`.
3. **Hard invariants never to violate:**
   - Content scripts (`extension/content/`): NEVER call `.click()`, `.submit()`, `.focus()`, `dispatchEvent(new MouseEvent(...))`, or mutate `.value`. NEVER read `.value`, `.defaultValue`, or `.innerText` of private inputs (`<textarea>`, `[contenteditable]`, `<input>` other than `submit/button/reset/image/checkbox/radio`). NEVER call `fetch()`, `WebSocket`, `getUserMedia()`, or play `<audio>`.
   - Privacy: Send ONLY `window.location.origin + window.location.pathname`. Scrub 12-digit, 10-digit, PAN-like, and 6+ digit numeric IDs from `page_title`, `page_headings`, and element labels/hints before leaving the tab.
   - Security: Keep `SARVAM_API_KEY` only in `backend/.env` (gitignored). Treat page text as untrusted; reject any LLM `target_id` not present in `dom_snapshot.elements`.
   - Deterministic flow: Run `is_goal_complete()` BEFORE calling the LLM. `"I'm done typing"` exits `SENSITIVE_PAUSE`. NEVER inject inline `[...]` or `<...>` tags into Bulbul V4 Pro text; map tones to verified Bulbul V4 Pro persona speaker IDs + `pace`/`pitch`/`loudness`/`temperature`, while running `strip_expressive_tags()` before `bulbul:v4-flash` fallback.
4. **Tokens note:** `SARVAM_API_KEY` powers Saarthi's runtime STT/LLM/TTS calls (protected by daily caps). Coding agents use your IDE/CLI model quota unless you explicitly configure a coding client to call Sarvam's `/v2/chat/completions` endpoint.

---

## Locked Architecture Summary

- **Languages:** `od-IN` (Odia) and `hi-IN` (Hindi) selectable via a 2-option toggle in the Floating Overlay Widget.
- **Primary Demo Flow:** `parivahan.gov.in/parivahan/` -> `sarathi.parivahan.gov.in` -> **Odisha (OD) / Karnataka (KA) DL Renewal (`Services on Driving Licence`)**.
- **Voice UX:** Tap-to-Start / Tap-to-Stop mic button only (25s auto-cap, strictly voice-first, no text input box).
- **CSP Immunity:** All `fetch()` calls run inside `background.js`; mic recording (`USER_MEDIA`) and MP3 playback (`AUDIO_PLAYBACK`) run inside MV3 `offscreen.html`/`offscreen.js` + `permissions.html`.
- **Server Switching:** `background.js` defaults to `http://localhost:8000` with a dev toggle (`chrome.storage.local`) for Render; `manifest.json` keeps both `http://localhost:8000/*` and the plain string `https://saarthi-api.onrender.com/*`.
- **Demo Replay:** `extension/demo_fallback.js` (loaded by `background.js`), triggered only via `Ctrl+Shift+D` in the widget or `?demo=1`, showing a prominent `DEMO REPLAY MODE` badge on both the widget and page spotlight.

---

## Phase 0 — Git Init & Kill-Switch Probes (STOP AT HUMAN CHECK)

### Slice 0.1 — Initialize Git Safely
- **Run:** `git init` in `D:\sarathi`.
- **Verify:** `git status` shows `backend/.env` and `backend/scripts/out/` are NOT tracked (ignored by `.gitignore`).

### Slice 0.2 — Complete Bulbul Probe (`Test 4` in `SPEC.md`)
- **Read:** `backend/scripts/test_bulbul_v4_pro.py`, `NOTES.md`, `.agents/skills/text-to-speech/SKILL.md`.
- **Edit `backend/scripts/test_bulbul_v4_pro.py` to test once:**
  1. `bulbul:v4-pro` REST + `convert_stream(output_audio_codec="mp3", speech_sample_rate=22050)` in **both `od-IN` and `hi-IN`** (using `'Online Services'` mixed in native script).
  2. Speaker persona options for tones (`warm_patient`, `encouraging`, `calm_recovery`, `privacy_reassure`) and whether candidate expressive tags work cleanly or get spoken aloud on `bulbul:v4-pro`.
  3. Whether `dict_id` parameter is accepted or rejected on `bulbul:v4-pro` (if rejected or unused, keep `ENABLE_PRONUNCIATION_DICT=false`).
  4. Verify `strip_expressive_tags()` strips any markup cleanly before `bulbul:v4-flash`.
- **Run once live** -> update `NOTES.md` with exact timings, speaker choices, verified expressive tag / tone mapping, and saved audio paths (`backend/scripts/out/*.wav`, `*.mp3`).

### Slice 0.3 — Minimal Extension Probes (`Tests 1–3` in `SPEC.md`)
- **Create minimal files:**
  - `extension/manifest.json` (MV3, permissions: `activeTab`, `scripting`, `sidePanel`, `storage`, `tabs`; host_permissions: `*://*.parivahan.gov.in/*`, `*://*.epfindia.gov.in/*`, `http://localhost:8000/*`, `https://saarthi-api.onrender.com/*`).
  - `extension/background.js` (Side Panel open, `guided_tab_id` in `chrome.storage.session`, `tabs.onUpdated` `status === "complete"` + 400ms wait -> re-inject content scripts & send `TAB_NAVIGATED`, `tabs.onCreated` `openerTabId` handoff).
  - `extension/permissions.html` + `extension/permissions.js` (one-time `getUserMedia({ audio: true })` tab helper that stops tracks, notifies Side Panel, and calls `window.close()`).
  - Minimal `extension/content/probe.js` (zero clicks/reads; tests `el.checkVisibility({ opacityProperty: true, visibilityProperty: true })`, `mouseover`/`focusin`/`transitionend` hover menu detection on `Online Services`, modal `[role="dialog"], .modal.in, .modal.show` close button detection, and returns sanitized element list).
  - Minimal `extension/sidepanel/index.html` + `probe_panel.js` (buttons: `Scan Page`, `Highlight Online Services`, `Test Mic` recording a valid `audio/webm;codecs=opus` blob).
  - Minimal placeholder PNG icons in `extension/icons/` (`16`, `48`, `128`).
- **Commit:** `git add` safe files (never `.env` or `out/`) and commit `Phase 0 probes`.

### HUMAN CHECK 1 (Mandatory Stop Gate)
User performs live on Chrome + `https://parivahan.gov.in/parivahan/`:
1. Ear-check `od-IN` and `hi-IN` audio samples in `backend/scripts/out/`.
2. Load `extension/` unpacked in `chrome://extensions`.
3. Verify Test 1 (`parivahan` -> `sarathi` cross-origin & new-tab handoff), Test 2 (hover `Online Services` + OD/KA state modal close detection), Test 3 (Side Panel mic + `permissions.html`).
4. Log any real DOM titles/headings/button labels from Odisha/Karnataka DL Renewal in `NOTES.md`. Do NOT start Phase 1 until all 4 pass or `SPEC.md` is updated.

---

## Phase 1 — FastAPI Backend (`backend/`)

> Always read `NOTES.md` and `SPEC.md` Section 5 before starting Phase 1.

### Slice 1A — Packaging, Config, Schemas & Session Store
- **Create:**
  - `backend/pyproject.toml` (`fastapi`, `uvicorn[standard]`, `httpx`, `pydantic-settings`, `slowapi`, `sarvamai>=0.1.52`, `python-dotenv`, `python-multipart`, `pytest`).
  - `backend/app/__init__.py`
  - `backend/app/config.py` (`pydantic_settings.BaseSettings` reading `backend/.env`: `SARVAM_API_KEY`, `SARVAM_STT_MODEL="saaras:v4"`, `SARVAM_LLM_MODEL="sarvam-105b-conversations"`, `SARVAM_TTS_MODEL="bulbul:v4-pro"`, `SARVAM_TTS_FALLBACK_MODEL="bulbul:v4-flash"`, `ENABLE_PRONUNCIATION_DICT=False`, `DAILY_MAX_LLM_CALLS=250`, `DAILY_MAX_STT_CALLS=150`, `DAILY_MAX_TTS_CHARS=75000`, `CORS_ALLOW_ORIGINS`).
  - `backend/app/schemas.py` — strict Pydantic v2 models:
    - `LanguageCode = Literal["od-IN", "hi-IN"]`
    - `InteractionKind = Literal["action", "user_choice", "private_text_input"]`
    - `DOMElement`: `id`, `tag`, `interaction_kind`, `is_private_input`, `is_visible`, `text` (max 120), `aria_label`, `placeholder`, `input_type`, `context_hint`, `parent_menu`, `quadrant`
    - `DOMSnapshot`: `url` (validated: scheme+host+path only, no `?` or `#`), `page_title`, `page_headings` (max 5), `has_active_modal`, `elements` (`max_length=120`)
    - `SessionCreateRequest` / `SessionCreateResponse`
    - `STTTranscribeResponse`
    - `GuideNextStepRequest` (`session_id`, `trigger_event`, `last_clicked_text`, `dom_snapshot`)
    - `GuideStepResponse` (matches `SPEC.md` §5.3 contract verbatim)
    - `TTSSpeakRequest` (`text` `max_length=400`, `language_code`, `bulbul_tone`, `pace_override`)
  - `backend/app/session_store.py` (in-memory dict with 30-min TTL cleanup, storing `goal_text`, `language_code`, `step_number`, `history`, `last_url_target`, `repeat_count`).

### Slice 1B — Guardrails & Rate Limits (`test_guardrails.py`)
- **Create:**
  - `backend/app/guardrails.py`:
    - `DailyBudgetBreaker`: UTC-day (`datetime.now(timezone.utc).date()`) reset; atomic check+increment for `llm_calls`, `stt_calls`, `tts_chars`; raises HTTP `503` JSON `{"error": "daily_demo_cap_reached"}` at limit; exposes `remaining_pct()`.
    - `get_real_client_ip(request)`: extracts leftmost non-empty public IP from `X-Forwarded-For`, falling back to `request.client.host`.
    - `limiter = Limiter(key_func=get_real_client_ip)` for `slowapi`.
    - Optional friction header helper (`X-Saarthi-Client: saarthi-extension`) and 3 MB STT byte cap validator.
  - `backend/tests/test_guardrails.py`: test UTC reset, exact `503` trip at LLM/STT/TTS limits, leftmost `X-Forwarded-For` IP parsing.
- **Verify:** `pytest backend/tests/test_guardrails.py`.

### Slice 1C — STT Service (`services/stt.py`)
- **Create `backend/app/services/stt.py`:**
  - Uses `AsyncSarvamAI(api_subscription_key=settings.SARVAM_API_KEY)`.
  - Parivahan keyterms list (<=50 terms, <=64 chars): `["Parivahan", "Sarathi", "Online Services", "Driving Licence", "DL Renewal", "Learner Licence", "Odisha", "Karnataka", "Apply Online", "Captcha", "OTP", "Date of Birth"]`.
  - Calls `client.speech_to_text.transcribe(file=(filename, audio_bytes, content_type), model=settings.SARVAM_STT_MODEL, mode="transcribe", language_code=language_code, input_audio_codec="webm", keyterms=PARIVAHAN_KEYTERMS)`.
  - Returns `(transcript, detected_language_code, latency_ms)`.

### Slice 1D — Prompts, Planner & Tests (`prompts.py`, `services/planner.py`, `test_planner.py`)
- **Create `backend/tests/fixtures/`:** Save sanitized JSON fixtures for `parivahan_home.json`, `parivahan_hover_open.json`, `sarathi_state_select.json`, `sarathi_modal_popup.json`, `sarathi_wrong_page.json`, `sarathi_dl_renewal_form.json` (using real OD/KA labels from `NOTES.md`).
- **Create `backend/app/prompts.py`:**
  - System prompt builder parameterized by `language_code` (`od-IN` Odia Unicode script vs `hi-IN` Devanagari script) with literal English UI labels in single quotes (`'Online Services'`), max 2 short sentences (<280 chars).
  - Prompt-injection wrapper `<UNTRUSTED_PAGE_DOM>...</UNTRUSTED_PAGE_DOM>`.
  - Rules: grounded `target_id` only; modal first when `has_active_modal=true`; `SELECT_CHOICE` + `SELECT_OWN` for `user_choice`; on `WRONG_PAGE` / `USER_CLICKED_OTHER` prefer on-page `Home` / menu link (`RECOVER_MENU`); NEVER emit `GOAL_COMPLETE`.
- **Create `backend/app/services/planner.py` implementing the exact 6-step deterministic order:**
  - **Step 0 (`is_goal_complete()` BEFORE LLM):** True iff host is `sarathi.parivahan.gov.in`, `page_title` or `page_headings` match target service (e.g., `DL Renewal` / `Services on Driving Licence` / `Application for Services on Driving Licence`), AND at least one visible `is_private_input: true` element exists. If true: skip LLM completely, target first visible `is_private_input: true`, return `status="GOAL_COMPLETE"`, `action_type="DONE"`, `bulbul_tone="privacy_reassure"`, `is_private_input=True` with localized completion message in `od-IN` or `hi-IN`.
  - **Step 1 (LLM Call):** Call `sarvam-105b-conversations` (`response_format={"type": "json_object"}`). If LLM outputs `GOAL_COMPLETE`, downgrade to `NEXT_STEP`.
  - **Step 2 (Grounding Guard):** Verify `target_id` exists in `dom_snapshot.elements`; else try normalized `target_label_en` match; else retry LLM once with explicit feedback; else return `NEED_CLARIFICATION`.
  - **Step 3 (Private-Input Override):** If matched element has `is_private_input is True`, force `status="SENSITIVE_PAUSE"`, `action_type="TYPE_PRIVATELY"`, `bulbul_tone="privacy_reassure"`, `is_private_input=True`.
  - **Step 4 (Choice Enforcement):** If `interaction_kind == "user_choice"`, force `status="SELECT_CHOICE"`, `action_type="SELECT_OWN"`, `is_private_input=False`.
  - **Step 5 (Loop Guard):** Track `(url, target_id)` in session; if repeated twice consecutively, inject loop-breaker hint on next call.
- **Create `backend/tests/test_planner.py`** (all mocked, zero live calls) covering every rule in `SPEC.md` §7.2 for both `od-IN` and `hi-IN`.
- **Verify:** `pytest backend/tests/test_planner.py`.

### Slice 1E — TTS Adapter, Server Expressive Tags & Fallback (`services/tts.py`, `test_tts_fallback.py`)
- **Create `backend/app/services/tts.py`:**
  - Read verified findings from `NOTES.md` for V4 Pro expressive tags / speaker-per-tone mapping and `dict_id` support.
  - Map `bulbul_tone` (`warm_patient`, `encouraging`, `calm_recovery`, `privacy_reassure`, `slow_repeat`) to verified V4 Pro expressive tags + tuned `pace`/`loudness`/`temperature` (within SDK ranges).
  - Primary call: `client.text_to_speech.convert_stream(..., model=settings.SARVAM_TTS_MODEL, output_audio_codec="mp3", speech_sample_rate=22050)` (6s timeout; include `dict_id` only if `ENABLE_PRONUNCIATION_DICT` is true).
  - Fallback on timeout / error: run `strip_expressive_tags(text)` first, then call `model=settings.SARVAM_TTS_FALLBACK_MODEL` (`bulbul:v4-flash`) and set `fallback_used = True` (`X-TTS-Fallback: true`).
- **Create `backend/tests/test_tts_fallback.py`:** Verify tag injection per tone and `strip_expressive_tags()` runs before `bulbul:v4-flash`.
- **Verify:** `pytest backend/tests/test_tts_fallback.py`.

### Slice 1F — Routers & FastAPI Entrypoint
- **Create:** `backend/app/routers/{health.py,session.py,stt.py,guide.py,tts.py}` and `backend/app/main.py` (with `slowapi` exception handler, CORS, `/api/v1` prefix).
- **Verify:** Run `pytest backend/tests` (all mocked unit tests pass) + local import check `python -c "from app.main import app; print('OK')"`.
- **Commit:** `Backend FastAPI core with guardrails, planner, TTS fallback, and unit tests`.

---

## Phase 2 — Full Chrome MV3 Extension (`extension/`)

### Slice 2A — `extension/content/dom_sanitizer.js`
- Scrub URL to `window.location.origin + window.location.pathname`.
- Scrub 12-digit IDs, 10-digit Indian phone numbers, PAN-like strings, and 6+ digit numbers from `page_title`, `page_headings`, `text`, `aria_label`, `context_hint`.
- Deterministic classification:
  - `action` (`is_private_input: false`): `a`, `button`, `[role="button"]`, `[role="menuitem"]`, `[role="tab"]`, `summary`, `input[type=submit|button|reset|image]`.
  - `user_choice` (`is_private_input: false`): `select`, `input[type=checkbox]`, `input[type=radio]`.
  - `private_text_input` (`is_private_input: true`): `textarea`, `[contenteditable]`, all remaining `input` elements. NEVER read `.value`, `.defaultValue`, or `.innerText`!
- Use `isElementActuallyVisible(el)` (`checkVisibility({ opacityProperty: true, visibilityProperty: true })` + `rect >= 8x8`).
- Include up to 30 hidden `<nav>` / `.dropdown-menu` `<a>` / `[role="menuitem"]` items with `is_visible: false` and `parent_menu`.
- Prioritize active modals (`[role="dialog"], .modal.in, .modal.show`, high-z-index visible overlays) at top with `has_active_modal: true`.
- Assign `data-saarthi-id="s_1"...`, disambiguate generic labels (`Click Here`, `Apply`, `Continue`, `Submit`, `Proceed`) with `context_hint` (<=50 chars), compute 3x3 `quadrant`, cap at 100 elements.

### Slice 2B — `extension/content/spotlight.js`
- Closed Shadow DOM `#saarthi-overlay-root` at `z-index: 2147483647`, `pointer-events: none`.
- Reposition on `scroll`, `resize`, `requestAnimationFrame`.
- Modes: `GUIDE` (Amber ring + `Step N · Click Here` / `Hover Here`), `SELECT_CHOICE` (Amber ring + `Step N · Choose Your Option`), `PRIVACY_PAUSE` / `GOAL_COMPLETE` (Blue solid frame + `Saarthi Paused — Type Privately`).
- `DEMO REPLAY MODE` fixed top-right badge when `isDemoReplay === true`.

### Slice 2C — `extension/content/action_watcher.js` & `extension/content/content.js`
- Capture-phase `click` listener: inside `target_id` -> `USER_CLICKED_TARGET`; other interactive element -> wait 700ms; if URL unchanged -> `USER_CLICKED_OTHER` (`{ clicked_text }`).
- `change` listener on `select`/`checkbox`/`radio` -> wait 500ms -> `USER_MADE_CHOICE`.
- `mouseover`, `focusin`, `transitionend` on `<nav>`/dropdown ancestors -> 150ms debounce -> emit `MENU_EXPANDED` with fresh snapshot when hidden children become visible.
- `MutationObserver` (600ms debounce) for dynamic modals/popups.
- `content.js` message router (`window.__SAARTHI_LOADED__` guard, zero fetch/mic/audio/clicks).

### Slice 2D — `extension/background.js`, `offscreen.html/.js`, `permissions.html/.js`, `manifest.json`
- Upgrade Phase 0 `background.js` to inject `dom_sanitizer.js`, `spotlight.js`, `action_watcher.js`, `content.js` in order, proxy all backend `fetch()` calls, manage `offscreen.html` (`USER_MEDIA`, `AUDIO_PLAYBACK`), and handle `TAB_NAVIGATED` + `openerTabId`.
- Default backend URL `http://localhost:8000` with optional Render toggle in `chrome.storage.local`.
- Double-check `manifest.json` keeps `"offscreen"`, `"http://localhost:8000/*"`, and plain string `"https://saarthi-api.onrender.com/*"` (no markdown links).

### Slice 2E — Closed Shadow DOM Floating Overlay Widget (`extension/content/content.js` + `widget.js`)
- Draggable, collapsible, semi-transparent Floating Overlay Widget inside Closed Shadow DOM (never squishes portal navbar).
- Includes `Odia (od-IN)` / `Hindi (hi-IN)` toggle, Tap-to-Start/Stop **Speak** button with live `"Recording..."` indicator (voice-only, no text input box), **Repeat Slowly**, **Re-Scan Page**, **Done / Stop**, prominent **"I'm done typing"** button during `SENSITIVE_PAUSE`, `DEMO REPLAY MODE` banner slot, exact Privacy Disclosure in footer (`SPEC.md` §1.1).
- Routes mic & audio actions via `chrome.runtime.sendMessage` -> `background.js` -> `offscreen.js` (`MediaRecorder` `audio/webm;codecs=opus` 25s cap; streamed `audio/mpeg` playback + `Repeat Slowly` `pace_override: 0.85`).
- Client state machine persisted in `chrome.storage.session` across cross-origin navigations (`TAB_NAVIGATED`, `MENU_EXPANDED`, `USER_CLICKED_TARGET`, `USER_CLICKED_OTHER`, `USER_MADE_CHOICE`, `USER_DONE_TYPING`).
- **Commit:** `Chrome MV3 extension with floating Shadow DOM widget, offscreen audio, and background fetch proxy`.

---

## Phase 3 — End-to-End Wiring & Live Verification (STOP AT HUMAN CHECK)

1. Start local FastAPI server inside `backend/`: `uvicorn app.main:app --reload --port 8000`.
2. Load `extension/` unpacked in Chrome and test `GET /api/v1/health`.
3. Run live walkthrough on `parivahan.gov.in` -> `sarathi.parivahan.gov.in` (Odisha/Karnataka DL Renewal) in **both `od-IN` and `hi-IN`**:
   - Speak goal -> `Online Services` hover expansion -> `Driving License Related Services` -> cross-origin jump to `sarathi.parivahan.gov.in` -> state dropdown (`SELECT_CHOICE`) -> info modal close -> intentional wrong click (`calm_recovery` + `RECOVER_MENU`) -> `Apply for DL Renewal` -> `GOAL_COMPLETE` / `SENSITIVE_PAUSE` (Privacy Blue) + `"I'm done typing"` (zero real personal data!).
4. Save anonymized live DOM snapshots into `backend/tests/fixtures/` and verify `pytest backend/tests/test_planner.py`.
5. **Commit:** `End-to-end verified Parivahan DL renewal flow and live fixtures`.

### HUMAN CHECK 2 (Mandatory Stop Gate)
1. Live end-to-end run with **no real personal data** entered or filmed.
2. Fresh-ZIP clean install test in Chrome.
3. Record one real non-technical person completing the flow + final demo video.

---

## Phase 4 — Offline Replay, Docs & Release Polish

### Slice 4A — `extension/sidepanel/demo_fallback.js`
- Hidden behind `Ctrl+Shift+D` in Side Panel or `?demo=1`.
- Replays recorded Parivahan DL Renewal steps (`od-IN` & `hi-IN`) cleanly when `.gov.in` returns 503.
- Forces `DEMO REPLAY MODE` banner in BOTH Side Panel and Shadow DOM overlay.

### Slice 4B — `README.md` & `BETA_FIELD_REPORT.md`
- **`README.md` (top of file):** 2-Minute Judge Install Steps -> Demo Video Link placeholder -> Exact Privacy Disclosure (`SPEC.md` §1.1) -> Replay Fallback Disclosure -> Local & Render run commands (`uvicorn app.main:app --proxy-headers --forwarded-allow-ips='*'`).
- **`BETA_FIELD_REPORT.md`:** Structured Bulbul V4 Pro findings using ONLY verified measurements from `NOTES.md` and explicit blanks/placeholders for live demo metrics (never invent numbers).

### Slice 4C — Release Verification & Deployment Readiness
- Run full `pytest` suite (`pytest backend/tests`) once after final edit.
- When deployed to Render: update Render host string in `manifest.json` & `sidepanel/config.js`, verify `GET /api/v1/health`, build clean release ZIP (excluding `backend/.env` and `backend/scripts/out/`), verify fresh install.
- **Commit:** `Offline demo replay, README, BETA_FIELD_REPORT, and release prep`.
