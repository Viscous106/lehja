#!/usr/bin/env python3
"""List the Bulbul v4-flash voices your key can use.

Sarvam has no voices endpoint, but an unknown speaker returns HTTP 400 that
names the accepted ones. This sends such a request and prints the answer, so you
can pick personas for warm / neutral / urgent and set LEHJA_VOICE_WARM_EN etc.

    SARVAM_API_KEY=... python scripts/list_voices.py [en-IN|hi-IN]
"""
import json
import os
import sys

import httpx

key = os.environ.get("SARVAM_API_KEY", "").strip()
if not key:
    sys.exit("Set SARVAM_API_KEY first (put it in .env, then: set -a; . ./.env; set +a)")
lang = sys.argv[1] if len(sys.argv) > 1 else "en-IN"
r = httpx.post("https://api.sarvam.ai/text-to-speech",
               headers={"api-subscription-key": key},
               json={"text": "hello", "language_code": lang, "model": "bulbul:v4-flash",
                     "speaker": "lehja_probe_not_a_voice"}, timeout=15)
print("HTTP", r.status_code)
try:
    print(json.dumps(r.json(), indent=2, ensure_ascii=False))
except ValueError:
    print(r.text)
print("\nFull catalogue with audio samples: "
      "https://docs.sarvam.ai/api/api-guides-tutorials/text-to-speech/voices")
