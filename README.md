# Kümmerer

Guest problems as cases that only close on proof. Built on Arbio's data pack for BIG BERLIN HACK
(`data/arbio/`, everything in it is invented by Arbio).

A *Kümmerer* is the person who takes care of something until it is really sorted. That is the job:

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
    node --env-file=.env kuemmerer.mjs board              # the board on Saturday 10:00
    node --env-file=.env kuemmerer.mjs replay --notes     # the rest of the day, event by event
    npm start                       # the API on http://localhost:8788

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
| `core/triage.mjs` | Closed questions over a chat, the message behind each answer, updates, "If" conditions |
| `core/playbook.mjs` | The plays: steps, teams, proof; the checks; what is written to the guest |
| `core/cases.mjs` | Cases: open the day, work the steps, react to events, replay, the board |
| `core/place.mjs` | A plan of each flat from its data; pins from equipment and check-in steps |
| `core/guide.mjs` | On-site tasks per case, directions from a position, the room that was said, the proof-photo check |
| `core/see.mjs` | A camera frame to a place on the plan; tagged spots with reference photos |
| `core/position.mjs`, `public/pose.js`, `public/map.js` | Position on the plan, steps and compass, the map |
| `core/decide.mjs` | Client for the Gemini decision model, with a disk cache |
| `server.mjs` | `/api/board`, `/api/replay`, `/api/cases/<id>/approve`, `/api/reset` |

## Outside services

| Service | Used for |
|---|---|
| Gemini `gemini-decision-1` | Reading chats, finding the message behind each answer, "If" conditions |

The guide page reads aloud with the browser's own voice and uses the browser's speech recognition where it exists.

No npm packages. Node 20.6 or newer.
