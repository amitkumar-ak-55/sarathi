# Saarthi — Vernacular Voice Co-Pilot for Government Portals

**Demo Video:** [Demo Video Link — FILL BEFORE SUBMISSION]

## 2-Minute Judge Install Steps

1. Download & unzip `saarthi-extension.zip` (or clone repo and use `extension/`).
2. Open `chrome://extensions`, toggle **Developer mode** ON, click **Load unpacked**, and select the extracted `extension/` folder.
3. Start the backend locally (below) or point extension storage to Render (`https://saarthi-api.onrender.com`), then open `https://parivahan.gov.in/parivahan/` and click the **Saarthi** extension icon to open the floating bottom-right overlay widget.

## Honest Privacy Disclosure

> "Saarthi never clicks buttons and never reads what you type in form fields. Your spoken voice and visible webpage titles, headings, and button/menu labels are sent to our backend and Sarvam AI to guide you."

## Replay Fallback Disclosure

Saarthi includes a **Demo Replay Mode** for continuity when `.gov.in` services are unavailable. It is triggered via the collapsible `Demo` drawer in the floating widget, the keyboard shortcut `Ctrl+Shift+D`, or by appending `?demo=1` to the target URL. When active, the system replays the Parivahan -> Sarathi DL Renewal flow. This mode always displays a visible `DEMO REPLAY MODE` badge on both the widget and the webpage Closed Shadow DOM overlay.

## Architecture Highlights

- **Floating translucent Closed Shadow DOM overlay widget** (`extension/content/widget.js`) plus an **amber/blue Closed Shadow DOM spotlight** (`spotlight.js`) and `dom_sanitizer.js` (URL origin+path only, ID/phone scrubbing, deterministic `is_private_input` vs `user_choice` lock).
- **100% `.gov.in` CSP immunity:** `background.js` proxies all `fetch()` calls. Microphone recording (`audio/webm;codecs=opus`, 25s cap) and MP3 playback are handled via the MV3 offscreen document (`offscreen.html`/`offscreen.js`) and `permissions.html`.
- **FastAPI backend:** `saaras:v4` for STT, `sarvam-105b-conversations` planner with pre-LLM `is_goal_complete()`, `bulbul:v4-pro` streaming MP3 TTS with persona/prosody tone mapping and `bulbul:v4-flash` fallback, daily credit circuit breaker, and proxy-aware `slowapi` rate limits.

## Local Run & Render Deployment

### Local backend

```bash
cd backend
cp .env.example .env
# Add SARVAM_API_KEY=... to .env
pip install -e .[dev]
uvicorn app.main:app --reload --port 8000
```

### Tests

```bash
cd backend && pytest -v
```
(25 mocked tests, zero live API calls.)

### Render deployment

Uses `backend/render.yaml` with start command:
```bash
uvicorn app.main:app --host 0.0.0.0 --port $PORT --proxy-headers --forwarded-allow-ips='*'
```
Health check endpoint: `/api/v1/health`.
