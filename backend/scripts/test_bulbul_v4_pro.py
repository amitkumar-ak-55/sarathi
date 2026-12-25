"""Phase 0 live Bulbul TTS probe for Saarthi.
Verifies ALL Test 4 criteria from SPEC.md Section 3 for both hero languages (od-IN and hi-IN) on bulbul:v4-pro.
Probes:
1. HTTP streaming in od-IN and hi-IN.
2. Expressive tones & candidate tags with different v4 persona speakers.
3. dict_id support check.
4. strip_expressive_tags + bulbul:v4-flash fallback.
"""
from __future__ import annotations
import os
import re
import sys
import time
from pathlib import Path
if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
from dotenv import load_dotenv
from sarvamai import SarvamAI
from sarvamai.core.api_error import ApiError
ROOT = Path(__file__).resolve().parents[1]
OUT_DIR = Path(__file__).resolve().parent / "out"

def strip_expressive_tags(text: str) -> str:
    """Remove bracketed or XML-style expressive tags before v4-flash fallback."""
    cleaned = re.sub(r"\[[^\]]+\]|<[^>]+>", " ", text)
    return re.sub(r"\s+", " ", cleaned).strip()

def run_probe() -> None:
    load_dotenv(ROOT / ".env")
    api_key = os.environ.get("SARVAM_API_KEY")
    if not api_key:
        raise RuntimeError("SARVAM_API_KEY not found in backend/.env or environment")
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    client = SarvamAI(api_subscription_key=api_key, timeout=20.0)

    # Probe 1: bulbul:v4-pro HTTP streaming in od-IN and hi-IN
    od_text = "ନମସ୍କାର, ଉପରେ ବାମ ପଟେ ଥିବା 'Online Services' ବଟନ୍ ଉପରେ କ୍ଲିକ୍ କରନ୍ତୁ।"
    hi_text = "नमस्ते, ऊपर बाईं तरफ़ जो 'Online Services' बटन चमक रहा है, उस पर क्लिक कीजिए।"
    for lang_code, text, label in [("od-IN", od_text, "od-IN"), ("hi-IN", hi_text, "hi-IN")]:
        out_name = f"v4_pro_{label}_stream.mp3"
        out_path = OUT_DIR / out_name
        print(f"\n[Probe 1] Streaming {label} with model=bulbul:v4-pro ...")
        t0 = time.perf_counter()
        try:
            chunks = list(
                client.text_to_speech.convert_stream(
                    text=text,
                    language_code=lang_code,
                    model=os.environ.get("SARVAM_TTS_MODEL", "bulbul:v4-pro"),
                    output_audio_codec="mp3",
                    speech_sample_rate=22050,
                    enable_preprocessing=True,
                )
            )
            mp3_bytes = b"".join(chunks)
            out_path.write_bytes(mp3_bytes)
            dt = int((time.perf_counter() - t0) * 1000)
            print(
                f"[Probe 1] OK ({dt} ms) -> saved {out_path} "
                f"({len(mp3_bytes)} bytes, {len(chunks)} chunks)"
            )
        except ApiError as exc:
            dt = int((time.perf_counter() - t0) * 1000)
            print(
                f"[Probe 1] API error for {label} ({dt} ms): status={exc.status_code}, body={exc.body}"
            )

    # Probe 2: Expressive tones & candidate tags on bulbul:v4-pro
    calm_bracket = "[calm] कोई बात नहीं, हम 'Home' बटन से वापस चलते हैं।"
    calm_angle = "<calm> कोई बात नहीं, हम Home बटन से वापस चलते हैं।"
    out_path_bracket = OUT_DIR / "v4_pro_tag_bracket.mp3"
    out_path_angle = OUT_DIR / "v4_pro_tag_angle.mp3"
    print(f"\n[Probe 2] convert_stream MP3 for bracket [calm] tag ...")
    t0 = time.perf_counter()
    try:
        chunks = list(
            client.text_to_speech.convert_stream(
                text=calm_bracket,
                language_code="hi-IN",
                model=os.environ.get("SARVAM_TTS_MODEL", "bulbul:v4-pro"),
                speaker="aparna_hi_customer",
                output_audio_codec="mp3",
                speech_sample_rate=22050,
                enable_preprocessing=True,
            )
        )
        mp3_bytes = b"".join(chunks)
        out_path_bracket.write_bytes(mp3_bytes)
        dt = int((time.perf_counter() - t0) * 1000)
        print(
            f"[Probe 2 bracket] OK ({dt} ms) -> saved {out_path_bracket} "
            f"({len(mp3_bytes)} bytes, {len(chunks)} chunks)"
        )
    except ApiError as exc:
        dt = int((time.perf_counter() - t0) * 1000)
        print(
            f"[Probe 2 bracket] API error ({dt} ms): status={exc.status_code}, body={exc.body}"
        )
    print(f"\n[Probe 2] convert_stream MP3 for angle <calm> tag ...")
    t0 = time.perf_counter()
    try:
        chunks = list(
            client.text_to_speech.convert_stream(
                text=calm_angle,
                language_code="hi-IN",
                model=os.environ.get("SARVAM_TTS_MODEL", "bulbul:v4-pro"),
                speaker="aparna_hi_customer",
                output_audio_codec="mp3",
                speech_sample_rate=22050,
                enable_preprocessing=True,
            )
        )
        mp3_bytes = b"".join(chunks)
        out_path_angle.write_bytes(mp3_bytes)
        dt = int((time.perf_counter() - t0) * 1000)
        print(
            f"[Probe 2 angle] OK ({dt} ms) -> saved {out_path_angle} "
            f"({len(mp3_bytes)} bytes, {len(chunks)} chunks)"
        )
    except ApiError as exc:
        dt = int((time.perf_counter() - t0) * 1000)
        print(
            f"[Probe 2 angle] API error ({dt} ms): status={exc.status_code}, body={exc.body}"
        )

    # Probe 2 continued: different v4 persona speakers via convert_stream MP3 -> save out/v4_pro_recovery_speaker.mp3
    recovery_text = "कोई बात नहीं, हम 'Home' बटन से वापस चलते हैं।"
    print(f"\n[Probe 2] convert_stream MP3 for recovery speaker (simran_hi_recovery) ...")
    t0 = time.perf_counter()
    try:
        chunks = list(
            client.text_to_speech.convert_stream(
                text=recovery_text,
                language_code="hi-IN",
                model=os.environ.get("SARVAM_TTS_MODEL", "bulbul:v4-pro"),
                speaker="simran_hi_recovery",
                output_audio_codec="mp3",
                speech_sample_rate=22050,
                enable_preprocessing=True,
            )
        )
        mp3_bytes = b"".join(chunks)
        out_path = OUT_DIR / "v4_pro_recovery_speaker.mp3"
        out_path.write_bytes(mp3_bytes)
        dt = int((time.perf_counter() - t0) * 1000)
        print(
            f"[Probe 2 recovery] OK ({dt} ms) -> saved {out_path} "
            f"({len(mp3_bytes)} bytes, {len(chunks)} chunks)"
        )
    except ApiError as exc:
        dt = int((time.perf_counter() - t0) * 1000)
        print(
            f"[Probe 2 recovery] API error ({dt} ms): status={exc.status_code}, body={exc.body}"
        )

    # Probe 3: dict_id support check on bulbul:v4-pro
    print("\n[Probe 3] Checking dict_id support on bulbul:v4-pro ...")
    try:
        resp = client.text_to_speech.convert(
            text="test",
            language_code="hi-IN",
            model="bulbul:v4-pro",
            speaker="aparna_hi_customer",
            dict_id="p_00000000",
        )
        print(f"[Probe 3] dict_id API response: status_code=200, body={resp}")
    except ApiError as exc:
        print(f"[Probe 3] dict_id API response: status_code={exc.status_code}, body={exc.body}")
        if exc.status_code == 404:
            print("404 -> dict_id accepted (dummy id missing)")
        elif exc.status_code == 400:
            print("400 -> dict_id rejected")

    # Probe 4: strip_expressive_tags + bulbul:v4-flash fallback
    tagged_text = "[privacy] कृपया अपना लाइसेंस नंबर सुरक्षित रूप से दर्ज करें।"
    stripped = strip_expressive_tags(tagged_text)
    print(f"\n[Probe 4] Stripped text: {stripped!r}")
    out_path = OUT_DIR / "v4_flash_fallback_hi.mp3"
    print(f"[Probe 4] Streaming with model=bulbul:v4-flash ...")
    t0 = time.perf_counter()
    try:
        chunks = list(
            client.text_to_speech.convert_stream(
                text=stripped,
                language_code="hi-IN",
                model="bulbul:v4-flash",
                speaker="aparna_hi_customer",
                output_audio_codec="mp3",
                speech_sample_rate=22050,
                enable_preprocessing=True,
            )
        )
        mp3_bytes = b"".join(chunks)
        out_path.write_bytes(mp3_bytes)
        dt = int((time.perf_counter() - t0) * 1000)
        print(
            f"[Probe 4] OK ({dt} ms) -> saved {out_path} "
            f"({len(mp3_bytes)} bytes, {len(chunks)} chunks)"
        )
    except ApiError as exc:
        dt = int((time.perf_counter() - t0) * 1000)
        print(
            f"[Probe 4] API error ({dt} ms): status={exc.status_code}, body={exc.body}"
        )

if __name__ == "__main__":
    run_probe()
