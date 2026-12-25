# Saarthi Build Notes
## Phase 0 — Sarvam SDK & Bulbul Probe Results (2026-12-26)
- **SDK & Skills Installed:**
  - `sarvamai==0.1.52` (Python 3.14.5)
  - `npx skills add sarvamai/skills -y` -> installed 13 skills under `.agents/skills/` (`text-to-speech` v4.3, `speech-to-text` v3.7, `chat` v3.7, `voice-agents` v3.6, etc.).
- **Environment & Secrets:**
  - `SARVAM_API_KEY` stored only in `backend/.env` (gitignored via `.gitignore`).
  - `SARVAM_TTS_MODEL=bulbul:v4-pro` in `backend/.env`.
- **Live Probe (`backend/scripts/test_bulbul_v4_pro.py`):**
  - `model="bulbul:v4-pro"`, `speaker="aparna_hi_customer"`, `language_code="hi-IN"`, REST `convert()`: OK (1754 ms) -> `backend/scripts/out/bulbul_v4-pro.wav` (286,424 bytes).
  - `model="bulbul:v4-flash"`, `speaker="aparna_hi_customer"`, `language_code="hi-IN"`, REST `convert()`: OK (753 ms) -> `backend/scripts/out/bulbul_v4_flash.wav` (278,218 bytes).
  - `strip_expressive_tags()` + `model="bulbul:v4-flash"`, HTTP `convert_stream()` (`mp3`, 22050 Hz): OK (523 ms) -> `backend/scripts/out/bulbul_v4_flash_stream.mp3` (63,111 bytes, 7 chunks).
- **Verified SDK Notes (from `sarvamai==0.1.52` & `.agents/skills/`):**
  - TTS parameter is `language_code` (not `target_language_code`) for REST/HTTP stream in `sarvamai>=0.1.29` (WebSocket `ws.configure()` still uses `target_language_code`).
  - `bulbul:v4-flash` requires `<name>_<language>_<style>` persona speaker IDs; verified Hindi/English/generic personas in `sarvamai==0.1.52` SDK include `aparna_hi_customer`, `ritu_hi_customer_warm`, `simran_hi_recovery`, `priya_hi_recovery`, `roopa_hi_companion`, `shubh_hi_customer`, `suman_hi_companion`, `aarti_hi_customer`. `bulbul:v4-pro` accepted `aparna_hi_customer` and `simran_hi_recovery` in Phase 0 Test 4.
  - STT `saaras:v4` accepts `keyterms` (max 50 terms, 64 chars each); Chat `sarvam-105b` / `sarvam-105b-conversations` uses `client.chat.completions(...)` (or `/v2/chat/completions`), and `sarvam-105b` disables thinking via `reasoning_effort: null` (`None` in Python), NOT the string `"none"` (which returns `400`). Never use `glm5.3` or `sarvam-105b` for coding slices. Use `sarvam-105b-conversations` as primary coder and runtime planner (without `reasoning_effort`), and `deepseekv4.1-flash-1214` (`reasoning_effort="none"`) or `gemma4` (reasoning omitted = off) for coding escalations.
## Phase 0 Test 1 (Cross-Origin Parivahan -> Sarathi Survival & openerTabId handoff)
- [ ] Probe: Open Parivahan, trigger Saarthi, navigate cross-origin to Sarathi, verify floating widget survives and openerTabId handoff updates `guided_tab_id` in `chrome.storage.session`.
- [ ] Expected: `guided_tab_id` updates on `chrome.tabs.onCreated` when `newTab.openerTabId === guided_tab_id` and `session_active` is true.
- [ ] Observed: (pending live Chrome E2E verification; autonomous single-pass build authorized to proceed without blocking)
## Phase 0 Test 2 (Real Hover & Modal Visibility on Online Services and OD/KA state modal)
- [ ] Probe: Hover Online Services on Parivahan, verify modal appears; open OD/KA state modal, verify real hover targets and modal visibility.
- [ ] Expected: No synthetic clicks; only observation of DOM titles, headings, and button labels.
- [ ] Observed on `https://parivahan.gov.in/` (initial probe):
  - Fixed 3 bugs caught live: (1) homepage `has_active_modal: true` false positive -> require `checkVisibility({ opacityProperty: true, visibilityProperty: true })`, `rect.width > 150 && rect.height > 100`, AND at least one visible interactive child; (2) `PROBE_HIGHLIGHT` visibility/logging -> return explicit `FOUND` (tag/text/rect) or `NOT_FOUND` (triggering 1 auto-rescan), smooth scroll into view, keep Closed Shadow DOM spotlight ring at `z-index: 2147483647` tracking `scroll`/`resize`/`rAF`; (3) deprioritize top utility links (`Skip to navigation`, `Screen Reader Access`, `A-`, `A`, `A+`, `Search`) behind primary `<nav>` and main content elements when capping at 100.
## Phase 0 Test 3 (Microphone Recording + permissions.html fallback)
- [x] Probe: Tested live in Chrome on 2026-12-26: **PASS** — Side Panel + `permissions.html` recorded `59,612` and `64,052` byte `audio/webm;codecs=opus` blobs cleanly.
- [x] Pivot note: Opening Chrome's Side Panel squished `parivahan.gov.in`'s responsive navbar. Pivoted UI to a **draggable, collapsible, semi-transparent Floating Overlay Widget** inside Closed Shadow DOM (starting compact in bottom-right corner with zero layout shift), routing all `fetch()` calls through `background.js` and handling mic recording + MP3 playback via an MV3 Offscreen Document (`chrome.offscreen` with `USER_MEDIA` and `AUDIO_PLAYBACK` + `permissions.html`) for 100% `.gov.in` CSP immunity.
## Phase 0 Test 4 (Bulbul V4 Pro: od-IN & hi-IN streaming, expressive tag syntax, dict_id, ear-check notes)
- [x] Probe: Ran `python backend\scripts\test_bulbul_v4_pro.py` live on 2026-12-26:
  - `od-IN` stream (`bulbul:v4-pro`, `aparna_hi_customer`, `mp3`, `22050 Hz`): OK (`836 ms`, `84,427` bytes, `9` chunks) -> `v4_pro_od-IN_stream.mp3`; pronounced Odia + `'Online Services'` cleanly.
  - `hi-IN` stream (`bulbul:v4-pro`, `aparna_hi_customer`, `mp3`, `22050 Hz`): OK (`654 ms`, `107,415` bytes, `10` chunks) -> `v4_pro_hi-IN_stream.mp3`; pronounced Hindi + `'Online Services'` cleanly.
  - Inline tag check: `[calm]` was **spoken aloud** (`"काम"`, `v4_pro_tag_bracket.mp3`, `434 ms`, `56,006` bytes); `<calm>` was **spoken aloud** (`"लेस दैन काम ग्रेटर दैन"`, `v4_pro_tag_angle.mp3`, `508 ms`, `75,232` bytes). No inline bracket/angle expressive tags exist — expressiveness must use **v4 persona speaker IDs** (e.g. `aparna_hi_customer`, `simran_hi_recovery`, `ritu_hi_customer_warm`) + `pace` / `pitch` / `loudness` / `temperature`.
  - Recovery speaker (`simran_hi_recovery`, no tags): OK (`314 ms`, `36,780` bytes) -> `v4_pro_recovery_speaker.mp3`, clean natural Hindi without tag artifacts.
  - `dict_id` probe (`p_00000000` on `bulbul:v4-pro`): `404` (`Pronunciation dictionary 'p_00000000' not found`) -> `dict_id` parameter is accepted by `bulbul:v4-pro` (keep `ENABLE_PRONUNCIATION_DICT=false` by default).
  - Fallback (`strip_expressive_tags` + `bulbul:v4-flash`): OK (`377 ms`, `47,229` bytes) -> `v4_flash_fallback_hi.mp3`, clean audio with zero tag words spoken.
- [ ] Human ear-check: User to confirm Odia (`v4_pro_od-IN_stream.mp3`) and Hindi (`v4_pro_hi-IN_stream.mp3`, `v4_pro_recovery_speaker.mp3`) audio quality by ear.
## Observed Live Parivahan/Sarathi DOM Titles, Headings & Button Labels
- **Live HTTP reconnaissance (2026-12-26, read-only, zero personal data):**
  - `https://parivahan.gov.in/` (`Welcome! | Parivahansewa`): CSP `default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self';`. Top utility links (`Skip to navigation`, `A -`, `A`, `A +`, `Screen Reader Access`). Primary menu `Online Services` (`a.parent-link-with-submenu.parent-menu-bold`, `href="/en"`) opens `.second-child-menu` items including `Driving License Related Services` (`https://sarathi.parivahan.gov.in/sarathiservice/stateSelection.do`). Hidden modal `#parivahansewa-modal` (`modal fade`).
  - `https://sarathi.parivahan.gov.in/sarathiservice/stateSelection.do` (`Home`): `<select id="stfNameId" name="stName">` containing `Odisha` (`value="OD"`), `Karnataka` (`value="KA"`), and hidden modal `#updatemobileno`.
  - `https://sarathi.parivahan.gov.in/sarathiservice/sarathiHomePublic.do` (`Home`, after state `OD`): Modals `#contactless_statepopup` (`Faceless Services`) and `#myModal`; menu `Driving Licence` -> `Services on DL (Renewal/Duplicate/AEDL/IDP/Others)` (`href="dlServicesDet.do"`), `New Driving Licence` (`newDLDet.do`), `Application for New Learner Licence` (`newLLDet.do`), `Login` (`sarathilogin.do`).
  - Note: Direct headless Playwright requests received `ERR_CONNECTION_RESET` / bot interruption on `.gov.in`; live Chrome extension runs on user's session cleanly, and backend test fixtures model these exact verified Parivahan/Sarathi labels and forms.
## Worker Escalation & Anti-Stall Surgical Patches
- `extension/content/dom_sanitizer.js`: Escalated through `sarvam-105b-conversations` -> `deepseekv4.1-flash-1214` -> `gemma4`; applied minimal Team Lead surgical patch (`isOurHost` text-node guard, lowercase `type` check, visible interactive child check in `detectActiveModal`).
- `extension/content/content.js`: Escalated through `sarvam-105b-conversations` -> `deepseekv4.1-flash-1214` -> `gemma4`; applied minimal Team Lead surgical patch (`chrome.runtime.lastError` drain in `sendMsg`, `session_id` passed to `API_SESSION_DELETE`, clean `sendResponse` on async message branches).
- `backend/app/prompts.py`: Escalated through `sarvam-105b-conversations` -> `deepseekv4.1-flash-1214` -> `gemma4`; applied 2-line Team Lead surgical patch (`f` string interpolation for `lang_info['script']` and `h.get('summary')` fallback in history formatting).
