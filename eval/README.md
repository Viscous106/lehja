# Tone eval

Measures how well the tone engine labels our own clips, and picks the confidence
threshold. Needs the same keys as the app (`GEMINI_API_KEY`) unless you pass `--fake`.

## 0. Record the clips (about 20 minutes per person)

`eval/clip_script.csv` has the 50 lines to act out, in six moods (10 rude-but-caring,
10 sarcastic, 8 angry, 8 neutral, 8 teasing, 6 worried; 6 of them are deliberately
ambiguous). The `how` column says how to deliver each one. The caring lines are meant to
be loud and hostile-sounding but warm, and the sarcastic ones nice words in a flat voice:
those are the cases the tone engine is judged on.

* Record with a phone voice-memo app, in a quiet room, phone 20-30 cm away. Any format works.
* One file per line, named `NN_speaker.ext`, where NN is the `id` (for example `07_mum.m4a`).
* Spread the 50 lines over at least 2 speakers, 4 or more lines each, and get some of them
  recorded by people outside the team. Each speaker should do a mix of moods, not just one.
* Only record people who agreed. The clips folder is git-ignored on purpose.
* Drop the files into `eval/clips/`, then run `python eval/make_labels.py`. It writes
  `eval/labels.csv`, and lists lines nobody recorded and files it could not match.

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
