#!/usr/bin/env python3
"""Turn recorded clips into eval/labels.csv.

Everyone reads the lines in eval/clip_script.csv (see eval/README.md) and saves each
recording as  NN_speaker.ext  (NN is the line id, e.g. 07_mum.m4a). Put the files in
eval/clips/, then:

    python eval/make_labels.py

It matches each file to its script line, writes eval/labels.csv, and tells you which
lines nobody recorded and which files it could not match. Nothing is uploaded or changed.
"""

from __future__ import annotations

import argparse
import csv
import re
import sys
from collections import Counter, defaultdict
from pathlib import Path

HERE = Path(__file__).resolve().parent
AUDIO = {".wav", ".m4a", ".mp3", ".aac", ".ogg", ".opus", ".flac", ".webm", ".mp4", ".caf", ".amr"}
NAME = re.compile(r"^(\d{1,2})_([A-Za-z][A-Za-z0-9-]*)$")


def read_script(path: Path) -> dict[str, dict]:
    with path.open(newline="", encoding="utf-8") as f:
        return {r["id"]: r for r in csv.DictReader(f)}


def build(script: dict[str, dict], clips: Path) -> tuple[list[dict], list[str], list[str]]:
    rows, unmatched = [], []
    seen: dict[str, set[str]] = defaultdict(set)
    for p in sorted(clips.iterdir()):
        if p.suffix.lower() not in AUDIO:
            continue
        m = NAME.match(p.stem)
        line = script.get(f"{int(m.group(1)):02d}") if m else None
        if not m or line is None:
            unmatched.append(p.name)
            continue
        speaker = m.group(2).lower()
        seen[line["id"]].add(speaker)
        rows.append({"file": p.name, "speaker": speaker, "text": line["text"], "surface": line["surface"],
                     "intent": line["intent"], "ambiguous": line["ambiguous"]})
    missing = [i for i in script if i not in seen]
    return rows, missing, unmatched


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--script", default=str(HERE / "clip_script.csv"))
    ap.add_argument("--clips", default=str(HERE / "clips"))
    ap.add_argument("--out", default=str(HERE / "labels.csv"))
    a = ap.parse_args(argv)
    clips = Path(a.clips)
    if not clips.is_dir():
        sys.exit(f"{clips} does not exist. Put the recordings there first.")
    rows, missing, unmatched = build(read_script(Path(a.script)), clips)
    if not rows:
        sys.exit(f"No usable recordings in {clips}. Name them like 07_mum.m4a.")
    with open(a.out, "w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=["file", "speaker", "text", "surface", "intent", "ambiguous"])
        w.writeheader()
        w.writerows(rows)
    speakers = Counter(r["speaker"] for r in rows)
    print(f"wrote {a.out}: {len(rows)} clips from {len(speakers)} speaker(s): "
          + ", ".join(f"{s} ({n})" for s, n in sorted(speakers.items())))
    print("intents:", dict(Counter(r["intent"] for r in rows)), "| ambiguous:",
          sum(r["ambiguous"] == "yes" for r in rows))
    if missing:
        print(f"script lines nobody recorded yet: {', '.join(missing)}")
    if unmatched:
        print(f"could not match these files (use NN_speaker.ext): {', '.join(unmatched)}")
    low = [s for s, n in speakers.items() if n < 4]
    if low:
        print(f"warning: need at least 4 clips per speaker for a baseline, short on: {', '.join(low)}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
