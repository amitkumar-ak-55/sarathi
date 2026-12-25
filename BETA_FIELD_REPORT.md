# Saarthi Bulbul V4 Pro Beta Evaluation Report

## 1. Environment & SDK
- SDK version: `sarvamai==0.1.52`, Python `3.14.5`
- Primary TTS model: `bulbul:v4-pro`
  - `output_audio_codec="mp3"`
  - `speech_sample_rate=22050`
  - `enable_preprocessing=True`
- Fallback TTS model: `bulbul:v4-flash` (with `strip_expressive_tags()` safety guard)

## 2. Phase 0 Test 4 Live Probe
**File:** `backend/scripts/test_bulbul_v4_pro.py`  
**Date:** 2026-12-26

### 2.1 REST `convert()` — `bulbul:v4-pro` (`aparna_hi_customer`, `hi-IN`)
- Latency: `1754 ms`
- Output: `286,424` bytes WAV (`bulbul_v4-pro.wav`)

### 2.2 REST `convert()` — `bulbul:v4-flash` (`aparna_hi_customer`, `hi-IN`)
- Latency: `753 ms`
- Output: `278,218` bytes WAV (`bulbul_v4_flash.wav`)

### 2.3 Stream — `bulbul:v4-pro` (`aparna_hi_customer`, MP3 22050 Hz, `od-IN`)
- Latency: `836 ms`
- Output: `84,427` bytes, `9` chunks (`v4_pro_od-IN_stream.mp3`)

### 2.4 Stream — `bulbul:v4-pro` (`aparna_hi_customer`, MP3 22050 Hz, `hi-IN`)
- Latency: `654 ms`
- Output: `107,415` bytes, `10` chunks (`v4_pro_hi-IN_stream.mp3`)

### 2.5 Inline Expressive Tag Discovery (CRITICAL FINDING)
- `[calm]` was spoken aloud as `"काम"`:
  - Latency: `434 ms`
  - Output: `56,006` bytes (`v4_pro_tag_bracket.mp3`)
- `<calm>` was spoken aloud as `"लेस दैन काम ग्रेटर दैन"`:
  - Latency: `508 ms`
  - Output: `75,232` bytes (`v4_pro_tag_angle.mp3`)

### 2.6 Architecture Adaptation
Replaced inline tags with server-side mapping of `bulbul_tone` to verified V4 persona speaker IDs:
- `aparna_hi_customer`
- `ritu_hi_customer_warm`
- `simran_hi_recovery`
- `roopa_hi_companion`

Plus tuned `pace`, `pitch`, `loudness`, and `temperature`, and added `strip_expressive_tags()` before synthesis and fallback.

### 2.7 Recovery Speaker Probe (`simran_hi_recovery`, no tags)
- Latency: `314 ms`
- Output: `36,780` bytes (`v4_pro_recovery_speaker.mp3`)

### 2.8 `dict_id` Probe (`p_00000000` on `bulbul:v4-pro`)
- Result: HTTP `404` — `Pronunciation dictionary 'p_00000000' not found`
- Confirms `dict_id` parameter is supported by `bulbul:v4-pro`
- `ENABLE_PRONUNCIATION_DICT=false` kept by default

### 2.9 Fallback Probe (`strip_expressive_tags` + `bulbul:v4-flash`)
- Latency: `377 ms`
- Output: `47,229` bytes (`v4_flash_fallback_hi.mp3`)

## 3. Milestone 4 Live End-to-End FastAPI Smoke Test
**Flow:** `POST /api/v1/guide/next-step` -> `POST /api/v1/tts/speak` on `parivahan_home.json`, `od-IN`

### 3.1 Planner (`sarvam-105b-conversations`)
- End-to-end latency: `1119 ms`
- Service latency: `1114 ms`
- Returned `NEXT_STEP` targeting `'Online Services'`

### 3.2 TTS (`bulbul:v4-pro`, `aparna_hi_customer`, `od-IN`)
- Latency: `1278 ms`
- Output: `125,805` bytes MP3
- Headers: `X-TTS-Model: bulbul:v4-pro`, `X-TTS-Fallback: false`

## 4. Pending Live Human Evaluation Sections
> The following sections require completion after the live Chrome walkthrough and human ear-check. **Do not populate with estimated values.**

### 4.1 Human Ear-Check Rating (Odia `od-IN` clarity & English `'Online Services'` code-mix naturalness)
`[FILL AFTER LIVE CHROME TEST]`

### 4.2 Human Ear-Check Rating (Hindi `hi-IN` clarity & recovery tone warmth)
`[FILL AFTER LIVE CHROME TEST]`

### 4.3 Live Chrome Extension E2E Walkthrough (`parivahan.gov.in` -> `sarathi.parivahan.gov.in` OD/KA DL Renewal, wrong-click recovery, Privacy Pause + `"I'm done typing"`)
`[FILL AFTER LIVE CHROME TEST]`

### 4.4 Real Non-Technical User Video Proof Notes
`[FILL AFTER LIVE CHROME TEST]`

## 5. Actionable Product Feedback for Sarvam Bulbul V4 Pro Team
1. **Inline tag literal pronunciation behavior:** Document that `[calm]` and `<calm>` are read aloud literally as `"काम"` and `"लेस दैन काम ग्रेटर दैन"` respectively, rather than being suppressed or mapped silently.
2. **SDK `language_code` vs WebSocket `target_language_code` naming gap:** Clarify and align the parameter naming between the SDK surface and the WebSocket transport to prevent integration confusion.
3. **Dedicated `od-IN` persona voice request:** Currently using `aparna_hi_customer` with `language_code="od-IN"`. Request a dedicated Odia (`od-IN`) persona voice to avoid cross-lingual speaker mismatch.
