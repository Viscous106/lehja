# ISL signing avatar: design

Branch: `ISL`. Status: built and reviewed (30 Nov 2026). Size: a small feature (frontend only, no server change).
Changes after approval: desktop placement moved from "inside the right panel" to "beside the captions";
कल / kal is not signed; see "Decided by you" and "My calls" below.

## Intent and why

Lehja writes what people say as live captions. Many Deaf readers know Indian Sign Language (ISL)
better than written Hindi or English. This adds an optional signing avatar next to the captions, so
those readers can follow a line in the language they know best. Captions always stay on.

## Goals

- A setting, "Sign language (ISL) · beta", **on by default** (changed on 30 Nov, at your request;
  Settings still turns it off and the choice is remembered). A slim sticker avatar signs the
  newest caption line.
- Looks like the rest of the app (Sticker Adda): cream paper, ink border, hard shadow, hand-drawn face.
- Works in demo mode with no keys, and live.
- Never slows or moves a caption. It runs beside them, the same way the tone tag does.

## Non-goals

- Not a full Hindi to ISL translator. It signs a small set of common words.
- No sign data from datasets, no machine learning, no new server calls.
- No backend or message-contract change (the contract is frozen; see issues #1 and #2).

## Anti-goals (failure even if it "works")

- Presenting unchecked signs as real, correct ISL. A Deaf reader could trust a wrong sign.
- Hiding a word the avatar cannot sign. Gaps must be visible.
- Making the captions less readable, narrower, or hidden to make room for the avatar.

## Constraints

- The poses are hand-drawn approximations by us. **No ISL signer has checked them.** That drives the
  labelling rules below.
- Today is 30 Nov. Submission closes 11:59 pm IST. Keep it small enough to finish and test today.
- `App.tsx` and `Composer.tsx` are shared with teammates. Keep edits small and in new files where possible.

## Approaches considered

Look of the signing (decision 1):

| | What | Trade-off |
|---|---|---|
| A | Real signer video clips | Most trusted, but only ~263 words, choppy joins, non-commercial data licence |
| **B** | **3D-style sticker avatar** | **Picked by you.** Smooth, fits the app, face can show tone. Poses are ours, unchecked |
| C | Pose lines (skeleton) | Real movement, but looks technical and loses the face |

Where it sits on desktop (decision 2), six options were compared in the real app:
pinned beside captions, **inside the right panel**, inside the newest caption, docked under the
captions, big sign-first, floating bubble. You first picked "Inside the right panel", then changed
your mind during the review and chose **"Pinned beside captions"** (the spot you marked yourself).
The right panel is left exactly as it was, so the orb, the state word and the reply keys stay.

## Decided by you

- Avatar: slim sticker avatar, five-finger hands (B).
- Desktop: pinned beside the captions, level with the "Hearing someone" card (from 1200 px wide).
  The listening card and the reply panel do not change. Below 1200 px there is no room beside the
  captions, so a shorter window sits above the listening card instead (my call).
- Reached from Settings, not a new screen. Captions always stay on.

## My calls (change any of these)

1. **Phone: just above the reply bar (P2).** You confirmed this when you said "the 2nd one". P2 sits next to
   the newest caption, which always lands at the bottom.
2. **Words to signs (decision 3): a small word list in the browser.** Hindi, English and Hinglish
   keywords map to sign names (खाना, khana, eat → EAT). No Gemini call, no server change, works in
   demo mode, and it can never invent a sign. A Gemini gloss step is the later upgrade.
3. **Words with no sign (decision 4): shown, not guessed.** No fingerspelling, because we have no
   checked letter signs. The window lists "Signed" and "Not signed" words, so gaps are visible.
4. **Tone on the face (decision 5):** the avatar's face uses the same hand-drawn faces as the tone
   stickers. It starts neutral at the caption and changes when the tone arrives.
5. **Labelling (decision 6):** the setting says "beta". The window always shows "Practice avatar,
   not checked by an ISL signer. Read the caption for the exact words." The README says the same.
6. **Vocabulary:** enough signs to cover the demo script's six lines where we can pose a word
   honestly; anything else shows as "Not signed".
7. **Calm motion** (existing setting): the avatar steps between poses with no tweening.
8. **कल / kal is not signed**, because it means both "yesterday" and "tomorrow" (found in review).

## Shape of the change

- `web/src/lib/sign.ts`: the poses, the word list, and a pure function from caption text to the
  list of signs and the words left out. No DOM, so it can be tested with `npm test`.
- `web/src/components/SignAvatar.tsx`: draws the avatar from a pose (port of the approved mockup),
  plays the queue, shows the sign keys and the Signed / Not signed lines.
- `web/src/lib/prefs.ts` + the settings sheet in `Overlays.tsx`: one new switch, `sign`, on by default.
- `App.tsx`: pass the newest caption and its tone; beside the captions from 1200 px wide.
  `Composer.tsx`: the shorter window above the reply bar (phone) or the listening card (narrow desktop).
- Tests: word list and sign extraction on the demo lines, plus the queue ("newest line wins").
- README: a short "Sign language (beta)" section with the honesty note.

## Left to the builder

Exact pose geometry, timings (about 0.4 s to move, 0.9 s to hold), sizes at each breakpoint, and the
exact word list, within the rules above.

## After today

Get an ISL signer to check or replace every pose. Then consider Gemini glossing and real sign data.
Until then it stays labelled beta.
