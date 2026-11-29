# Build plan

The engine works end to end with the stand-in reader. These tasks prove it with the real model and add what is
missing. Work in order. Each task ends with its check passing, `npm test` green and one commit.

## Rules

- Commits: the git identity configured in this folder, one short line, no co-author lines, no tool or assistant
  names anywhere in the repo.
- Keys come from `process.env` only. Never print, log or commit one.
- No npm packages. Every model call goes through a cached client like `core/decide.mjs`.
- The model never writes a fact into a case. Facts come from the data or from an exact message.
- New logic gets a test that runs without network.

## 1. First real run

- `node --env-file=.env kuemmerer.mjs board --notes > out/board.txt` and
  `node --env-file=.env kuemmerer.mjs replay --notes > out/replay.txt`.
- Read both against `data/arbio/SITUATIONS.md`. List every case that is wrong: wrong kind, wrong urgency, a case
  that should not exist (an old, settled topic), a missing case.
- Fix causes, not single cases: question wording and criteria in `core/triage.mjs`, thresholds, the 72 hour window.
- Check: each of the 14 situations has the right case or cases at 10:00, and no case is about something settled.

## 2. Answer key and score

- `data/answers.json`: per situation the expected cases at 10:00 (kind, urgency, unit) and the findings that must
  appear (double booking, lock battery, washing machine, the next guest of an unfit flat).
- `tools/score.mjs`: prints per situation right, wrong, missing, extra; writes `out/score.json`.
- Check: the table prints for 14 situations.

## 3. Emails and non-guest sources

- The ops mailbox (`emails.json`) is not read yet. Read each mail with the same closed questions, find the flat
  it names in plain text, and open or update a case. S10 (noise complaint from the building) must appear at 10:00.
- Check: S10 is on the board with the building's mail as evidence.

## 4. Replies in the guest's language

- `core/write.mjs`: the texts in `core/playbook.mjs` stay the source of what is said. A `gemini-4-neon` call
  rewrites each into the guest's language and tone. Code checks that every number, time, date and flat name from
  the source text is still in the result; otherwise the source text is sent.
- Check: Laura (S14) is answered in Italian, the Hoffmanns (S06) in German, with the facts unchanged.

## 5. "If" events on real answers

- Run the replay to Monday. For every "If" event print the condition, the list it was judged against and the
  answer. Fix wrong ones by making the log entries say plainly what was done.
- Check: S01 technician call, S02 key box, S08 double booking (must not reach "someone is living here") behave
  as the pack describes.

## 6. Voice and WhatsApp

- Copy `core/listen.mjs`, `core/speak.mjs` and `core/whatsapp.mjs` from the Kiebitz repo.
- A spoken or WhatsApp message from a guest enters as a guest message on the right reservation and runs through
  the same path as a chat message.
- Check: a recorded sentence "The door does not open" opens or updates a case.

## 7. API for the frontend

- `docs/api.md`: every route with a real example response, generated from the running server.
- Add `GET /api/events` (server-sent events) so a page can follow a replay live at a chosen speed.
- Check: a page can show the board, play the day and approve a decision using only the documented routes.

## 8. The guide on real phones

- Start a https tunnel to the app (motion sensors and the microphone need https on a phone). Open
  `guide.html?case=<id>` for S01 on an iPhone and an Android phone. Report for each: plan and pins shown, tap,
  room chips, "Tell", "Speak", "Follow my steps" after the permission tap, the proof photo with a real photo.
- Run `checkPhoto` on real photos: one that shows the right thing, one dark, one of something else. Tune the
  questions in `core/guide.mjs` until all three come out right.
- Speak in the guest's language with Gradium (`core/speak.mjs` from Kiebitz) and keep the browser voice as the
  fallback. Laura's case (S14) speaks Italian.
- Check: on both phones a person is guided to the boiler, takes the photo, and the task closes.

## 9. Real plans and 3D

- Let a unit take a plan photo or a scan file (copy the routes and `twin/build-twin.mjs` from Kiebitz). When a
  unit has one, `core/place.mjs` uses it in place of the schematic and pins are placed by room name.
- Show the 3D model with the pins and the live position next to the case on the desktop.
- Check: one flat with a real plan shows the same guide on the real rooms, and the dot moves on the 3D model
  while the phone moves.
