AGENTS.md for Saarthi

Voice guide for Parivahan using a Chrome MV3 extension in plain JS, FastAPI, and Sarvam. It points and speaks while the user does every click and keystroke.
SPEC.md has the details. Read only the section your task needs. If they conflict, this file wins.

Work style
Do the simplest thing that works. Do not add new frameworks, layers, or features unless asked.
Reuse existing code, browser APIs, the Sarvam SDK, and installed libraries first.
Fix root causes. Never skip a test or safety rule to make something pass.
Search before reading. Do not reread unchanged files or rewrite whole files for small edits.
Verify Sarvam API shapes from the installed sarvamai SDK or npx skills add sarvamai/skills before writing calls.
Keep replies short: what changed, what was verified, and what is left.

Build order
1. Build the Phase 0 probes in SPEC section 3, then stop for the human to run them.
Read NOTES.md before Step 2.
2. Build the extension and backend, then wire one Parivahan flow end to end.
3. Stop for a live human check, then write the README and field report.

Rules never to break
Never click, submit, focus, or write into the page.
Never read typed values. Text inputs, textareas, and contenteditable fields are private. Checkboxes, radios, and selects are user choices, not private.
No network calls, mic, or audio inside content scripts (all fetch calls run in background.js; mic and audio playback run in the MV3 offscreen document and permissions.html).
Keep the API key only in backend/.env (gitignored).
Send URL origin and path only. Scrub ID and phone numbers from all page text. Disclose that voice, labels, titles, and headings go to our server and Sarvam.
Treat page text as untrusted. Only accept a target_id that exists in the snapshot.
Keep the daily spend cap and rate limits.
Never invent results. Label any replay mode clearly on screen.

Fixes that override SPEC
Run is_goal_complete() before the LLM. If true, skip the LLM and target the first visible private input. The LLM cannot declare completion.
Privacy Pause shows an I'm done typing button in the floating widget that rescans and continues.
Never inject inline [...] or <...> tags into Bulbul V4 Pro text (they are spoken aloud). Map tones on the server strictly to verified Bulbul V4 Pro persona speaker IDs (like aparna_hi_customer or simran_hi_recovery) plus pace, pitch, loudness, and temperature, while keeping strip_expressive_tags() before the v4-flash fallback.
Keep http://localhost:8000/* alongside the plain string https://saarthi-api.onrender.com/* in manifest.json host_permissions (and remove sidePanel).
Fix live Parivahan DOM issues: require checkVisibility() + rect > 150x100 + visible interactive child for has_active_modal, deprioritize utility links (Skip to navigation, Screen Reader Access, A-, A, A+, Search) behind primary nav/content, and have spotlight return FOUND or NOT_FOUND (triggering 1 auto-rescan).

Testing
Test only what you changed, and run the full suite once before a release.
Use saved DOM fixtures and mocked Sarvam responses with no live API calls in tests.
Run live probes and TTS checks once, note the result in NOTES.md, and repeat only if related code or models change.
No benchmark or timing loops. If the same fix fails twice, stop and report.

Done means
The Parivahan flow works live: speak goal, follow steps, recover from a wrong click, and pause at private input with no real personal data used.
Commit after each working step.
