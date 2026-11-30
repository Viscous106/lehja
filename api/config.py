"""Runtime settings, read once from the environment.

Every variable is optional. With nothing set, Lehja boots in demo replay mode.
"""

from __future__ import annotations

import os
from dataclasses import dataclass
from pathlib import Path

HERE = Path(__file__).resolve().parent


def _int(name: str, default: int) -> int:
    raw = os.environ.get(name, "").strip()
    try:
        return int(raw) if raw else default
    except ValueError:
        return default


def _str(name: str, default: str = "") -> str:
    return os.environ.get(name, "").strip() or default


@dataclass(frozen=True)
class Settings:
    sarvam_api_key: str
    gemini_api_key: str
    mode: str  # auto | live | demo
    static_dir: Path
    fixtures_dir: Path
    max_live_sessions: int
    max_session_minutes: int
    sessions_per_hour_per_ip: int
    tone_model: str = "gemini-3.5-flash-lite"
    tone_threshold: float = 0.6
    stt_language: str = "hi-IN"
    speaks_per_hour_per_ip: int = 60
    feedback_per_hour_per_ip: int = 120
    feedback_per_hour_total: int = 2000  # all readers together, so one noisy client cannot skew /stats
    trust_proxy: bool = False  # read the real client address from X-Forwarded-For (only behind your own proxy)
    voices: tuple = ()  # ((tone, language), speaker) pairs overriding the TTS defaults

    @property
    def has_stt_key(self) -> bool:
        return bool(self.sarvam_api_key)

    @property
    def has_tone_key(self) -> bool:
        return bool(self.gemini_api_key)

    @property
    def has_tts_key(self) -> bool:
        return bool(self.sarvam_api_key)

    @property
    def live(self) -> bool:
        """True when the mic should go to the real speech provider."""
        if self.mode == "demo":
            return False
        if self.mode == "live":
            return True
        return self.has_stt_key

    def status(self) -> dict:
        """Per-provider state the UI shows in its banner. Never includes keys."""

        def state(has_key: bool) -> str:
            if not has_key:
                return "key_not_set"
            return "live" if self.live else "off"

        return {
            "t": "status",
            "mode": "live" if self.live else "demo",
            "stt": state(self.has_stt_key),
            "tone": state(self.has_tone_key),
            "tts": state(self.has_tts_key),
            "demo_available": True,
        }


def _float(name: str, default: float) -> float:
    try:
        return float(os.environ.get(name, "").strip() or default)
    except ValueError:
        return default


def _voices() -> tuple:
    """LEHJA_VOICE_<WARM|NEUTRAL|URGENT>_<EN|HI> overrides, e.g. LEHJA_VOICE_WARM_EN."""
    found = []
    for tone in ("warm", "neutral", "urgent"):
        for short, lang in (("EN", "en-IN"), ("HI", "hi-IN")):
            v = _str(f"LEHJA_VOICE_{tone.upper()}_{short}")
            if v:
                found.append(((tone, lang), v))
    return tuple(found)


def load_settings() -> Settings:
    mode = _str("LEHJA_MODE", "auto").lower()
    if mode not in {"auto", "live", "demo"}:
        mode = "auto"
    return Settings(
        sarvam_api_key=_str("SARVAM_API_KEY"),
        gemini_api_key=_str("GEMINI_API_KEY"),
        mode=mode,
        static_dir=Path(_str("LEHJA_STATIC_DIR", str(HERE / "static"))),
        fixtures_dir=Path(_str("LEHJA_FIXTURES_DIR", str(HERE / "fixtures" / "replay"))),
        max_live_sessions=_int("LEHJA_MAX_LIVE_SESSIONS", 2),
        max_session_minutes=_int("LEHJA_MAX_SESSION_MINUTES", 10),
        sessions_per_hour_per_ip=_int("LEHJA_SESSIONS_PER_HOUR_PER_IP", 10),
        tone_model=_str("LEHJA_TONE_MODEL", "gemini-3.5-flash-lite"),
        tone_threshold=min(max(_float("LEHJA_TONE_THRESHOLD", 0.6), 0.0), 1.0),
        stt_language=_str("LEHJA_STT_LANGUAGE", "hi-IN"),
        speaks_per_hour_per_ip=_int("LEHJA_SPEAKS_PER_HOUR_PER_IP", 60),
        feedback_per_hour_per_ip=_int("LEHJA_FEEDBACK_PER_HOUR_PER_IP", 120),
        feedback_per_hour_total=_int("LEHJA_FEEDBACK_PER_HOUR_TOTAL", 2000),
        trust_proxy=_str("LEHJA_TRUST_PROXY", "0").lower() in {"1", "true", "yes"},
        voices=_voices(),
    )
