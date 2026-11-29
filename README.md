# Settled

Guest problems as cases that only close on proof. Built on Arbio's data pack for BIG BERLIN HACK
(`data/arbio/`, everything in it is invented by Arbio).

The guest is settled in the flat, and the problem is settled: finished, with proof. That is the job:

1. **Read.** Every guest chat becomes closed questions for a decision model: what is the problem, how urgent,
   is a child or someone's health involved, is the guest still waiting. Each answer points at the exact message.
2. **Find.** Plain code looks through bookings, locks, equipment and the cleaning plan for problems nobody has
   written about yet: a flat booked twice, a door lock at 9% with a guest arriving at night, a guest who was told
   the washing machine works when the unit data says it is out of order.
3. **Plan.** Each kind of problem has a play (`core/playbook.mjs`): the steps, the team that owns each, and what
   counts as proof. The plays come from Arbio's `HOW_WE_WORK.md`, with its "what often goes wrong" notes as steps.
4. **Chase.** The system does what is safe to do itself: answers the guest, creates the job, calls the technician,
   holds a replacement flat. Decisions about money or a move are prepared and wait for a person.
5. **Prove.** A case closes when the guest confirms, the lock reports a healthy battery, or the party confirms.
   "The technician says it is fixed" does not close it. If the guest then says it is still broken, it reopens
   and shows both statements.

## On site: the guide

A case often needs someone standing in the flat: the guest at the boiler, Field Ops at a door lock, a cleaner
with a list. `guide.html?case=<id>` is that person's screen, in any phone browser:

- **The flat as a plan with pins.** Arbio's pack has no floor plans, so the plan is drawn from each unit's own
  room list and area, and the pins come from its equipment list ("Router: hallway cupboard, top shelf") and
  check-in steps. It shows the right rooms, not exact walls. A plan photo or a scan can replace it (`twin/plan.mjs`).
- **Where you are, from the live camera.** With "Live camera" on, a frame goes to the decision model about once
  a second with closed questions: which room is this, which of the flat's landmarks are in view, and does the
  view match a spot that was tagged before. The answer moves the dot on the plan. Between two looks the phone's
  steps and compass move it. A room change needs two looks in a row; a tagged spot is believed at once.
- **Tagging.** Whoever walks the flat once (the owner, Field Ops) points the camera at a spot and names it:
  "fuse box", "water stop". The frame is kept as a reference photo and the spot becomes a pin. From then on the
  camera recognises it, and cases can send people there.
- **Without the camera** it still works: a tap on the plan, the room you name (typed or spoken), or the photo
  you just took. No app to install.
- **What to do there.** The next task of the case, said in one or two sentences relative to where you are:
  "You are in the hallway. Go to the bathroom."
- **Proof.** A task that asks for a photo is done only when the photo passes the check: usable, and showing
  the right thing.

## Run it

    cp .env.example .env            # add GEMINI_API_KEY
    npm test                        # no key and no network needed
    node --env-file=.env settled.mjs board              # the board on Saturday 10:00
    node --env-file=.env settled.mjs replay --notes     # the rest of the day, event by event
    npm start                       # the board on http://localhost:8788
    node --env-file=.env tools/score.mjs            # the board at 10:00 against data/answers.json
    node --env-file=.env tools/make-api-docs.mjs    # docs/api.md from the running app

Add `--fake` to any command to use a keyword stand-in for the model (`test/fake.mjs`). It is for working on
the engine without a key. Its reading is crude; the real reading is done by the model.

The pack lists, per situation, what can still happen after 10:00. Lines that start with "If" only happen when
the team acted, or did not. In the replay each such condition is one closed question to the model, asked against
the list of what the system actually did.

## What is where

| File | Owns |
|---|---|
| `core/world.mjs` | The data pack loaded and indexed; free flats for a move; the log of what was done |
| `core/findings.mjs` | Problems found in the data without a model |
| `core/triage.mjs` | Closed questions over a chat (one per kind of problem), the message behind each answer, one reading per new guest message, "If" conditions |
| `core/write.mjs` | Replies in the guest's language, with a check that every number, time, date and flat name survived |
| `core/listen.mjs`, `core/speak.mjs`, `core/whatsapp.mjs` | Speech to text, text to speech, WhatsApp in and out |
| `core/score.mjs`, `data/answers.json`, `tools/score.mjs` | The answer key for 10:00 and the score against it |
| `core/playbook.mjs` | The plays: steps, teams, proof; the checks; what is written to the guest |
| `core/cases.mjs` | Cases: open the day, work the steps, react to events, replay, the board |
| `core/place.mjs` | A plan of each flat from its data, or its stored plan photo or scan; pins from equipment and check-in steps |
| `core/scan.mjs`, `twin/plan.mjs`, `twin/build-twin.mjs`, `vendor/figure-kit` | A 3D scan or a plan photo to rooms; the flat as a 3D page with pins and the live position |
| `twin/walls.mjs` | Any plan built up for the 3D view the way figure-kit draws rooms: floors, low walls, doors between rooms that touch, the front door, furniture by room |
| `core/guide.mjs` | On-site tasks per case, directions from a position, the room that was said, the proof-photo check |
| `core/see.mjs` | A camera frame to a place on the plan; tagged spots with reference photos |
| `core/position.mjs`, `public/pose.js`, `public/map.js` | Position on the plan, steps and compass, the map |
| `core/decide.mjs` | Client for the Gemini decision model, with a disk cache |
| `server.mjs` | Every route, see `docs/api.md` |

## Partner technologies

| Technology | What it does here | Where |
|---|---|---|
| Google DeepMind: Gemini `gemini-decision-1` | Reads chats, finds the message behind each answer, judges "If" conditions, the live camera look, proof photos, the voice agent's intent | `core/decide.mjs`, `core/triage.mjs`, `core/see.mjs`, `core/guide.mjs` |
| Google DeepMind: Gemini `gemini-4-neon` | Rewrites a reply into the guest's language; code checks the facts | `core/generate.mjs`, `core/write.mjs` |
| Gradium | A spoken guest message to text; the guide's turn-by-turn instruction as speech | `core/listen.mjs`, `core/speak.mjs` |
| Vonage Messages API | WhatsApp in (`/webhooks/whatsapp`) and the answer back; tickets to the people the owner set up | `core/whatsapp.mjs`, `core/tickets.mjs` |
| Vonage Verify and SMS | The code before door instructions and before the owner's portal; text-message tickets | `core/vonage.mjs` |
| ClickHouse | The case log: every case event and model call; the desk's numbers (`GET /api/stats`: cases, proof, minutes to proof) | `core/caselog.mjs` |
| Tavily | Finds the maker's manual or help page for the broken appliance and puts the links on the helper's ticket (`GET /api/tickets/<token>/help`, `GET /api/cases/<id>/help`) | `core/lookup.mjs` |
| Aikido | Scans this repository (code, secrets, dependencies); see Security | |
| F13 vector model (track partner) | Traces a plan photo into rooms | `core/vector.mjs`, `twin/plan.mjs` |

Each one is switched on by its key in `.env`. Without a key that part steps aside and the rest works:
no ClickHouse means the log goes to `out/caselog.jsonl`, no Tavily means no manual links.

## Security

- No packages are installed: the app is Node's standard library plus the files here, so there is no
  dependency to go out of date.
- Keys live only in `.env`, which is never committed. Nothing in the history holds one.
- The server listens on `127.0.0.1` unless `HOST` says otherwise.
- Owners sign in with a code to their phone; door instructions open only after a code to the guest's phone.
  Codes are tried at most five times and live five minutes. The session cookie is signed, `HttpOnly` and
  `SameSite=Lax`.
- Every writing request is limited per address (8 a minute for codes and sign-in); request bodies have size
  limits; uploads are checked by their first bytes, not by their name.
- Webhooks are taken only when Vonage signed them or they carry the shared secret.
- Pages are built with DOM calls and `textContent`, never `innerHTML`; the Content-Security-Policy allows no
  inline scripts. Links from the web search are `https` only and open with `noopener noreferrer`.
- File paths are never built from free text: unit ids must match their pattern and static files must stay
  inside `public/`.

Every model answer is kept in `.cache/`, so a replay that ran once is instant the next time.

## A guest message from anywhere

A message typed on the board, a spoken message or a WhatsApp message goes the same way as a chat message of
the replay: one reading of the message against the guest's cases, the cases change, one answer goes back in
the guest's language. On the board, open a case and use "The guest writes or speaks".

## On a phone

Camera, motion sensors and microphone need https. Any https tunnel to port 8788 works; the pages use relative
addresses, so the app can sit under a secret path (`https://host/<secret>/`). A case can be addressed by its
situation, so a link stays the same across restarts: `guide.html?case=S01`. Every look of the live camera is
appended to `out/see.jsonl`; `tools/try-see.mjs` runs the same reading on photos from disk.

The guide reads aloud with Gradium in the guest's language and falls back to the browser's own voice. It uses
the browser's speech recognition where it exists.

No npm packages. Node 20.6 or newer.
