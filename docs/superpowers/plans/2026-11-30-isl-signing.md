# ISL Signing Avatar Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** An optional, off-by-default "Sign language (ISL) · beta" setting that makes a slim sticker avatar sign the newest caption's known words, beside the captions.

**Architecture:** All in the browser, no server change. A pure module turns caption text into a list of signs and a pure function turns elapsed time into an avatar pose. A React component draws the avatar from that pose. The desktop "Hearing someone" card swaps its orb for the avatar, and on phones the avatar docks above the reply bar.

**Tech Stack:** React 19, TypeScript, Vite, `motion/react` (existing), `node --test` for tests (`npm test`, files in `web/tests/*.test.mjs` import `.ts` directly).

**Spec:** `docs/superpowers/specs/2026-11-30-isl-signing-design.md`

## Global Constraints

- Setting name: **"Sign language (ISL) · beta"**, off by default. Captions always stay on and are never narrowed, hidden, slowed or moved.
- No backend or message-contract change. Do not touch `api/`.
- The avatar window **always** shows this exact note: `Practice avatar, not checked by an ISL signer. Read the caption for the exact words.`
- Gaps are visible: show "Signed" and "Not signed" lines. **No fingerspelling.** Signs play in caption order (this is signed words, not ISL grammar; say so in the README).
- Timing: `moveMs` 420, `holdMs` 900. Calm motion (existing `useCalm()`) means no tweening: poses snap.
- Desktop: the orb in the "Hearing someone" card is replaced by the avatar; the "Start listening" button and the state word ("Hearing someone", etc.) stay. Phone: the window sits just above the reply bar (hidden while the reply form is open).
- Face: starts neutral, then follows the tone sticker's `intent` when `state === "chip"`; `unclear`, `cues_only` or no tone means neutral.
- Style: existing Sticker Adda tokens in `web/src/styles.css` (`--st-ink`, `--lilac`, `--marigold`, `--mint`, `.chip`-style borders, hard shadows). Must look right on light and dark paper.
- Works in demo mode with no keys. `App.tsx` and `Composer.tsx` are shared with teammates: keep edits small.
- **Git:** never run git write commands. Every "Commit" step means: print the exact `git add` and `git commit -s -m "..."` for the user to run, on branch `ISL`. No Claude/Anthropic attribution in messages.

## Review Focus

1. A caption with no known words, or empty/punctuation only: avatar stays at rest, "Not signed" lists the words, nothing throws or shows `NaN`. (Tasks 1, 2)
2. A new caption arrives while the last one is still signing: the newest line wins and signing restarts from rest. (Tasks 1, 3)
3. A repeated word ("खाना खा") signs once; a very long caption stops at 12 signs and says how many more were left out. (Task 2)
4. Spelling variants: Devanagari with or without the nukta ("फ़ोन"/"फोन"), mixed case Latin ("Phone"), digits ("10"). (Task 2)
5. Tone missing, late, `unclear` or `cues_only`: the face stays neutral and never shows the "unclear" question-mark face. (Task 1)

---

### Task 1: Signs, poses and the timeline (`web/src/lib/sign.ts`)

**Files:**
- Create: `web/src/lib/sign.ts`
- Test: `web/tests/sign.test.mjs`

**Interfaces:**
- Produces:
  - `type Pt = [number, number]`
  - `interface Arm { e: Pt; w: Pt; rot: number; ext: [number, number, number, number, number]; spread: number }` (`ext` = thumb, index, middle, ring, little; 0 curled, 1 straight; `rot` 0 = fingers up)
  - `type Gloss = "EAT" | "TIME" | "TEN" | "PHONE" | "KEEP-DOWN" | "NOW" | "COME" | "GOOD" | "TOMORROW" | "DOCTOR" | "CLOSE"`
  - `interface Pose { a: Arm; b: Arm; hint: string }`; `const POSES: Record<Gloss, Pose>`; `const REST: { a: Arm; b: Arm }`; `const SHOULDERS: { a: Pt; b: Pt }`
  - `const TIMING: { moveMs: number; holdMs: number }`
  - `function lerpArm(p: Arm, q: Arm, t: number): Arm`
  - `interface Frame { index: number; a: Arm; b: Arm; done: boolean }` (`index` is the sign being shown, `-1` at rest)
  - `function frameAt(signs: readonly Gloss[], ms: number, calm?: boolean): Frame`
  - `function totalMs(signs: readonly Gloss[]): number`
  - `function signFace(tone?: { state: string; intent?: string }): Mood` (`Mood` is a type-only import from `../components/Faces`)

**Pinned values** (approved in the mockup; `SHOULDERS = { a: [136, 220], b: [184, 220] }`):

```ts
REST = { a: { e: [122,282], w: [126,338], rot: 185, ext: [.8,.9,.9,.9,.9], spread: 3 },
         b: { e: [198,282], w: [194,338], rot: 175, ext: [.8,.9,.9,.9,.9], spread: 3 } }
EAT:       a { e:[92,262],  w:[134,172], rot:38,  ext:[.55,.6,.62,.6,.5],  spread:2 }  b REST.b
TIME:      a { e:[96,268],  w:[138,244], rot:62,  ext:[.3,1,.28,.26,.25],  spread:3 }  b { e:[228,262], w:[176,252], rot:-92, ext:[.7,.95,.95,.95,.9], spread:2 }
TEN:       a { e:[86,262],  w:[102,196], rot:-12, ext:[1,1,1,1,1], spread:13 }         b { e:[234,262], w:[218,196], rot:12,  ext:[1,1,1,1,1], spread:13 }
PHONE:     a { e:[86,246],  w:[108,150], rot:8,   ext:[1,.26,.26,.26,1], spread:16 }   b REST.b
KEEP-DOWN: a { e:[88,264],  w:[128,262], rot:84,  ext:[.85,1,1,1,1], spread:2 }        b { e:[232,264], w:[192,262], rot:-84, ext:[.85,1,1,1,1], spread:2 }
NOW:       a { e:[90,266],  w:[124,236], rot:28,  ext:[.9,1,1,1,1], spread:6 }         b { e:[230,266], w:[196,236], rot:-28, ext:[.9,1,1,1,1], spread:6 }
```

`hint` text for the six: bunched fingers to the mouth; point at the wrist; both hands, all fingers open; thumb and little finger at the ear; flat hands, pressing down; both palms, a short drop. Author rough poses for COME ("both index fingers curl toward the body"), GOOD ("flat hand from the chin, out"), TOMORROW ("thumb on the cheek, hand rolls forward"), DOCTOR ("two fingers at the wrist, like a pulse"), CLOSE ("flat hands meet in the middle") in the same style; they are approximations covered by the beta label.

- [ ] **Step 1: Install dependencies and get a baseline**

Run: `cd web && npm ci && npm test`
Expected: install succeeds (needs network; if the sandbox blocks the registry, retry that command outside the sandbox), existing 5 test files pass.

- [ ] **Step 2: Write the failing tests** in `web/tests/sign.test.mjs` (import with `await import("../src/lib/sign.ts")`; use `node:test` + `assert/strict` like the other test files):

  - `frameAt([], 0)` → `index -1`, `done true`, `a` deep-equals `REST.a`.
  - `frameAt(["EAT"], 0)` → `index 0`, `done false`, `a` deep-equals `REST.a`.
  - `frameAt(["EAT"], TIMING.moveMs).a` deep-equals `POSES.EAT.a`.
  - mid-move: `frameAt(["EAT"], TIMING.moveMs / 2).a.w[0]` is strictly between `REST.a.w[0]` and `POSES.EAT.a.w[0]`.
  - hold: `frameAt(["EAT"], moveMs + holdMs - 1).index === 0`; at `moveMs + holdMs` → `index -1`, `done true`, `a` deep-equals `REST.a`.
  - second sign: `frameAt(["EAT","TEN"], moveMs + holdMs + moveMs).index === 1` and `a` deep-equals `POSES.TEN.a`.
  - calm: `frameAt(["EAT"], 1, true).a` deep-equals `POSES.EAT.a`.
  - `totalMs(["EAT","TEN"]) === 2 * (moveMs + holdMs)`; `totalMs([]) === 0`.
  - bad time: `frameAt(["EAT"], -50)` and `frameAt(["EAT"], NaN)` both give `index 0` and `a` deep-equal `REST.a`.
  - `signFace`: `undefined`, `{state:"unclear"}`, `{state:"cues_only"}`, `{state:"chip"}` (no intent) → `"neutral"`; `{state:"chip", intent:"caring"}` → `"caring"`; `{state:"chip", intent:"angry"}` → `"angry"`.
  - every pose in `POSES` and `REST`: all numbers finite, `ext` has 5 values in `[0, 1]`, `hint` is a non-empty string.

- [ ] **Step 3: Run to verify they fail**

Run: `cd web && node --test tests/sign.test.mjs`
Expected: FAIL, cannot find `../src/lib/sign.ts`.

- [ ] **Step 4: Implement `web/src/lib/sign.ts`** to the interfaces above. `frameAt` is a pure function of elapsed time: each sign takes `moveMs + holdMs`; during the first `moveMs` of step `i` it eases (ease-in-out) from the previous pose (`REST` for `i = 0`) to the pose of `signs[i]`; then holds. Past the last sign it returns the rest frame with `index -1, done true`. Non-finite or negative `ms` count as 0. `calm` skips the ease (t = 1 from the first instant). Copy `lerpArm` from `.superpowers/_avatar-js.txt` (approved mockup source).

- [ ] **Step 5: Run to verify they pass**

Run: `cd web && node --test tests/sign.test.mjs`
Expected: all pass.

- [ ] **Step 6: Commit** (print for the user)

```bash
git add web/src/lib/sign.ts web/tests/sign.test.mjs
git commit -s -m "Add sign poses, timeline and tone face"
```

---

### Task 2: Words to signs (`web/src/lib/signWords.ts`)

**Files:**
- Create: `web/src/lib/signWords.ts`
- Test: `web/tests/signwords.test.mjs`

**Interfaces:**
- Consumes: `type Gloss` from `./sign` (type-only import; do not value-import from `./sign`, Node's test runner can't resolve extensionless value imports).
- Produces:
  - `const MAX_SIGNS = 12`
  - `interface Signed { signs: Gloss[]; missed: string[]; more: number }` (`signs` in caption order; `missed` = unique content words with no sign, in first-seen order; `more` = signs dropped past the cap)
  - `function signsFor(text: string): Signed`

**Word list** (`WORDS`, keys NFC-normalized at module load, matched lowercase):
EAT: खाना, खा, खाओ, khana, kha, eat · TIME: बज, बजे, बजा, समय, baje, baj, time · TEN: दस, das, ten, 10 · PHONE: फोन, फ़ोन, phone, mobile · KEEP-DOWN: रख, रखो, rakh, rakho · NOW: अब, अभी, ab, abhi, now · COME: आ, आओ, aao, come · GOOD: अच्छा, अच्छी, accha, achha, good · TOMORROW: कल, kal, tomorrow · DOCTOR: डॉक्टर, doctor · CLOSE: बंद, band, close, closed.
`STOP` (function words, never listed as missed): है, हैं, हो, गया, गए, गई, ले, दे, का, की, के, को, से, में, पर, भी, तो, ही, और, या, कि, यह, वह, ये, वो, ने, the, a, an, is, are, to, of.

- [ ] **Step 1: Write the failing tests** in `web/tests/signwords.test.mjs` (`await import("../src/lib/signWords.ts")`):

  - Maa line `"खाना खा ले! दस बज गए हैं, phone रख दे अब।"` → `signs` `["EAT","TEN","TIME","PHONE","KEEP-DOWN","NOW"]`, `missed` `[]`, `more 0`.
  - `"आ गए बेटा? बहुत late हो गया।"` → `signs ["COME"]`, `missed ["बेटा","बहुत","late"]`.
  - `"Doctor का appointment कल सुबह ग्यारह बजे है।"` → `signs ["DOCTOR","TOMORROW","TIME"]`, `missed ["appointment","सुबह","ग्यारह"]`.
  - `"वाह, बहुत अच्छा किया, exact change भी नहीं लाए।"` → `signs ["GOOD"]`.
  - `"मैंने कितनी बार बोला है, gate बंद रखो!"` → `signs ["CLOSE","KEEP-DOWN"]`.
  - empty `""`, whitespace, and `"…!?"` → `{ signs: [], missed: [], more: 0 }`.
  - variants: `"Phone PHONE फ़ोन फोन"` → `["PHONE"]` (both nukta spellings, case, consecutive duplicates collapsed); `"10"` → `["TEN"]`.
  - non-consecutive repeats are kept: `"phone eat phone"` → `["PHONE","EAT","PHONE"]`.
  - cap: `"eat phone "` repeated 15 times → `signs.length === MAX_SIGNS` and `more === 18`.
  - long unknown text (500 characters of repeated unknown words) → `signs []` and `missed` has no duplicates.

- [ ] **Step 2: Run to verify they fail**

Run: `cd web && node --test tests/signwords.test.mjs`
Expected: FAIL, cannot find `../src/lib/signWords.ts`.

- [ ] **Step 3: Implement `signsFor`** in `web/src/lib/signWords.ts`: NFC-normalize and lowercase the text, split on `/[^\p{L}\p{M}\p{N}]+/u` (keeps Devanagari combining marks), look each token up in `WORDS`, collapse consecutive duplicate signs, cap at `MAX_SIGNS` (extras counted in `more`), and collect unknown non-`STOP` tokens (deduplicated) into `missed`.

- [ ] **Step 4: Run to verify they pass**

Run: `cd web && node --test tests/signwords.test.mjs && npm test`
Expected: all pass.

- [ ] **Step 5: Commit** (print for the user)

```bash
git add web/src/lib/signWords.ts web/tests/signwords.test.mjs
git commit -s -m "Map caption words to signs, and list the words left out"
```

---

### Task 3: The avatar window (`web/src/components/SignAvatar.tsx`)

**Files:**
- Create: `web/src/components/SignAvatar.tsx`
- Modify: `web/src/styles.css` (append a "sign window" block)

**Interfaces:**
- Consumes: `POSES, REST, SHOULDERS, TIMING, frameAt, signFace, type Arm, type Gloss` from `../lib/sign`; `signsFor` from `../lib/signWords`; `Face` from `./Faces`; `useCalm` from `./feel`; `type ToneMsg` from `../lib/types`.
- Produces:
  - `interface SignFeed { text: string; key: string; tone?: ToneMsg; line: number }` (`text` is `""` before any caption)
  - `function SignWindow(props: { feed: SignFeed; status: string; compact?: boolean }): JSX.Element`

No unit test: the logic is tested in Tasks 1 and 2, and drawing is checked by typecheck here and by screenshots in Task 5.

- [ ] **Step 1: Implement `SignWindow`.** Behavior:
  - `signs = useMemo(() => signsFor(feed.text), [feed.text])`. Playback restarts from time 0 whenever `feed.key` changes (newest line wins). A `requestAnimationFrame` loop sets the frame from `frameAt(signs.signs, now - start, calm)` and stops once `done`; cancel it on unmount and on key change.
  - Draws one `<svg viewBox="62 58 196 272" preserveAspectRatio="xMidYMax meet" role="img" aria-label="Sign language avatar">`: body, neck, arms and hands as JSX ported from `.superpowers/_avatar-js.txt` (slim body, `HS = 1.28`, stroke widths 17 / 11.5, `SHOULDERS`). Do not use `dangerouslySetInnerHTML`.
  - The head is the existing `<Face mood={signFace(feed.tone)} size={40} />` inside the head transform (`translate(160 116) scale(2.05) translate(-20 -20)`), with hair and ears drawn around it. Override `.sign-head .face .head` fill to skin `#ffd9b8` and thinner strokes in CSS.
  - Layout top to bottom: header (`Sign language`, a `beta` chip, `line {feed.line}`), the `status` text (the app's state word, e.g. "Hearing someone"), the avatar, a row of key chips for `signs.signs` with the current `frame.index` highlighted (`.on`), then text lines `Signed: EAT · TEN …` and `Not signed: बेटा, बहुत, late` (show at most 6 words, then `+N more`; show `+{more} more words not signed` when the cap was hit), then the exact note from Global Constraints. With `feed.text === ""`, show `Signs appear here when someone speaks.` instead of the two lines.
  - `compact` shrinks the avatar height for phones and hides the key chips.
- [ ] **Step 2: Add CSS** (`.sign-win`, `.sign-head`, `.sign-keys`, `.sign-lines`, `.sign-note`) using existing tokens: lilac dotted background, 3px `--line` border, hard shadow like `.card`, fixed ink/skin colours so it looks the same in dark mode.
- [ ] **Step 3: Verify**

Run: `cd web && npm run typecheck`
Expected: no errors.

- [ ] **Step 4: Commit** (print for the user)

```bash
git add web/src/components/SignAvatar.tsx web/src/styles.css
git commit -s -m "Add the signing avatar window"
```

---

### Task 4: Setting and wiring

**Files:**
- Modify: `web/src/lib/prefs.ts`, `web/src/components/Overlays.tsx:213-216`, `web/src/components/Composer.tsx`, `web/src/App.tsx`

**Interfaces:**
- Consumes: `SignWindow`, `SignFeed` from `./SignAvatar`.
- Produces: `Prefs.sign: boolean` (default `false`); `Composer` prop `sign?: SignFeed | null`.

- [ ] **Step 1: Prefs.** Add `sign: boolean` to `Prefs` and `sign: false` to `DEFAULTS` in `web/src/lib/prefs.ts` (old saved prefs merge over defaults, so no migration).
- [ ] **Step 2: Settings switch.** In `SettingsSheet`, in the group with "Tone tags … Calm motion", add `<Switch label="Sign language (ISL) · beta" hint="A practice avatar signs a few common words. Captions always stay on." on={prefs.sign} flip={() => set({ sign: !prefs.sign })} />`.
- [ ] **Step 3: Composer.** Add `sign?: SignFeed | null` to `Props`. Wide layout: when `p.sign` is set, render `<SignWindow feed={p.sign} status={p.stateWord} />` in place of the `.listen-top` block (keep the `Start listening` button below it). Phone layout: render `<SignWindow compact feed={p.sign} status={p.stateWord} />` after `{!open && ticket}` inside `.dock`, only while `!open`.
- [ ] **Step 4: App.** Build the feed from the newest caption in `items`: `text` and `tone` of the last `kind === "caption"` item (or `text ""` and key `"none"` if there is none), `key` its `key`, `line` the number of caption items. Pass `sign={prefs.sign ? feed : null}` to `<Composer>`.
- [ ] **Step 5: Verify**

Run: `cd web && npm run typecheck && npm test && npm run build`
Expected: all succeed.

- [ ] **Step 6: Commit** (print for the user)

```bash
git add web/src/lib/prefs.ts web/src/components/Overlays.tsx web/src/components/Composer.tsx web/src/App.tsx
git commit -s -m "Add the sign language setting and show the avatar in the right panel"
```

---

### Task 5: README, gitignore and a visual check

**Files:**
- Modify: `README.md` (add a "Sign language (beta)" section after "Gesture replies"; add a row to the Status table), `.gitignore` (add `.superpowers/`)
- Scratch (not committed): a Playwright script in `.superpowers/` that serves `web/dist` with `npx vite preview --port 4173` and uses `page.routeWebSocket("**/ws", ...)` to play a fake server: send a `status` message (`mode "demo"`), then `caption_final` and `tone` messages for the Maa line and for a line with no known words.

README section must say: off by default; signs a small list of common words in the order they were spoken (this is signed words, not ISL grammar); words it can't sign are listed, never guessed or fingerspelled; the poses are our approximations and **have not been checked by an ISL signer**; no data leaves the device; calm motion snaps between poses.

- [ ] **Step 1: Write the README section and `.gitignore` line.**
- [ ] **Step 2: Build and screenshot** with the scratch script, at 1440 and 390 wide, light and dark, plus once with Settings opened and the switch on.

Check in the screenshots:
  - With the setting off, no avatar window anywhere (default state).
  - On desktop, the avatar replaces the orb inside the "Hearing someone" card, the state word and "Start listening" are still there, and no caption is covered.
  - On phone, the window sits just above the reply bar and is gone while the reply form is open.
  - The Maa line shows the sign chips and `Signed: EAT · TEN · TIME · PHONE · KEEP-DOWN · NOW`; the no-known-words line shows only `Not signed: …`.
  - The exact practice note is visible, and the face is the soft caring face after a `caring` tone arrives.
  - With Calm motion on, the poses step without in-between frames.
- [ ] **Step 3: Final checks**

Run: `cd web && npm run typecheck && npm test && npm run build`, then `git diff --stat main...ISL` (from the repo root).
Expected: all pass; changed files are only under `web/`, `docs/`, `README.md` and `.gitignore`; nothing under `api/`.

- [ ] **Step 4: Commit** (print for the user)

```bash
git add README.md .gitignore docs/superpowers
git commit -s -m "Document the sign language beta and ignore brainstorm scratch files"
```
