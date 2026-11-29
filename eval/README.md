# Tone eval

Measures how well the tone engine labels our own clips, and picks the confidence
threshold. Needs the same keys as the app (`GEMINI_API_KEY`) unless you pass `--fake`.

## 1. Put the clips here

```
eval/clips/*.wav            any audio ffmpeg can read, one sentence each
eval/labels.csv             one row per clip
```

`labels.csv` columns (header required):

| column | meaning |
| --- | --- |
| `file` | file name inside `eval/clips/` |
| `speaker` | who spoke it (clips of one speaker form that speaker's baseline) |
| `text` | what was said (the transcript the model would get from Sarvam) |
| `surface` | how it sounded: loud, soft, flat, fast, excited, shaky, neutral |
| `intent` | what was meant: caring, sarcastic, teasing, angry, worried, neutral |
| `ambiguous` | `yes` if a listener could not tell (these should end as "tone unclear"), else `no` |

Record with several speakers, including people outside the team, and say in the
README that the set is self-recorded and acted.

## 2. Run

```bash
cd api && . .venv/bin/activate
set -a; . ../.env; set +a                 # GEMINI_API_KEY
python ../eval/eval_tone.py               # real model: writes eval/results.md
python ../eval/eval_tone.py --fake        # no keys: checks the harness only
```

Options: `--setups A,B,C` · `--target-precision 0.85` · `--clips DIR` · `--labels FILE` · `--out FILE`.

## 3. What it reports

Three setups, same clips:

* **A** audio + text (no cue numbers)
* **B** audio + text + our cue numbers (what the app sends)
* **C** text only

For each: intent macro-F1, surface+intent pair accuracy, p50/p95 latency, failures.
Then a threshold sweep (0.40 to 0.90): chips shown, chip precision, wrong chips,
and correct-silence rate on the `ambiguous` clips. The recommended threshold is the
one that shows the most chips while chip precision stays at or above the target.
The result goes into `LEHJA_TONE_THRESHOLD` (default 0.6).

Notes: in the eval each speaker's baseline is built from that speaker's *other* clips
(leave one out) and counts as ready with at least 3 of them, because the 30-second
rule is about live sessions, not about what we are measuring. Report `n` and the date
with every number; do not present these as general accuracy.
