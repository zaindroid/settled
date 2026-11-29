# Settled

**Guest problems that only close on proof.** A voice-first app for short-stay flats: the guest talks, a live
agent finds them in the flat through the phone camera and walks them to the fix, and what a guest cannot fix
becomes a ticket on the right person's WhatsApp. Nothing is closed until there is proof it works.

Built for the Arbio track at BIG BERLIN HACK, on Arbio's data pack (`data/arbio/`, everything in it is
invented by Arbio).

**Try the web app:** https://zainey.tail51b02f.ts.net/s-0iRNASKkmVrT/

**LiDAR scanning works only in the iPhone and iPad version of the app**, on a device with a LiDAR sensor. The
web app does everything else in any phone browser, and takes the flat as a scan file (OBJ or PLY) or a photo
of the floor plan instead.

## What makes it different

- **A live agent that knows where you are.** The phone camera places the guest on a 3D twin of the flat about
  once a second: which room, which landmarks are in view, which tagged spot. The agent then gives turn-by-turn
  directions by voice through the doorways ("Turn right. Walk 5 metres to the bathroom."), and answers
  "where am I", "how far", "I'm lost" from the route.
- **The flat as a 3D twin, made by the owner in minutes.** From a LiDAR scan (OBJ or PLY), a photo of the floor
  plan, or just the room list. The owner walks the flat once, points at the boiler, the fuse box, the water
  stop, and names them. From then on the camera recognises those spots and cases send people there.
- **Fix it with me.** The agent takes the guest step by step through the fix at the right spot, and a photo
  proves it worked. The photo is checked: usable, and showing the right thing.
- **Tickets where people already are.** What needs a person goes to the cleaner, plumber or property manager
  the owner added, on WhatsApp or by text, with the guest's photos and the maker's manual for the appliance.
  One tap says done; the guest confirms; the owner is told.
- **It finds problems before anyone writes.** Plain code reads bookings, locks, equipment and the cleaning
  plan: a flat booked twice, a door lock at 9% with a guest arriving at night, a guest who was told the
  washing machine works when the unit data says it is out of order.
- **Proof, not promises.** A case closes when the guest confirms, the lock reports a healthy battery, or the
  proof photo passes. "The technician says it is fixed" does not close it. If the guest says it is still
  broken, it reopens and shows both statements.
- **Any guest, any channel.** In the app, by voice, or on WhatsApp, in any of 42 languages. Replies go back in
  the guest's language, and code checks that every number, time, date and flat name survived the rewrite.
- **Private things stay private.** Door instructions open only after a code to the guest's phone; the owner's
  portal only after a code to the owner's.

## Who sees what

| Page | For | What they do there |
|---|---|---|
| `guest.html` | The guest | Talk or type, get in, fix it with the agent, follow a ticket |
| `guide.html?case=<id>` | Whoever stands in the flat | The plan, the live position, the route, the next step by voice, the proof photo |
| `owner.html`, `setup.html` | The owner | Add a home, scan it or upload its plan, tag its spots, add the people to call |
| `ticket.html?t=<token>` | Cleaner, plumber, manager | What is wrong, where, the photos, the manual, Done or Reject |
| `desk.html` | The team | Every case with its proof, the day replayed event by event, the numbers from the case log |

Every page is a plain web page that also runs inside the iPhone app: `docs/native.md` describes the bridge
that feeds the phone's own tracking and scan into the same twin.

## How a case moves

1. **Read.** Every guest chat becomes closed questions for a decision model: what is the problem, how urgent,
   is a child or someone's health involved, is the guest still waiting. Each answer points at the exact
   message. Scored against a hand-written answer key (`tools/score.mjs`): 14 of 14 situations read correctly.
2. **Find.** Code looks through the data for problems nobody has written about yet.
3. **Plan.** Each kind of problem has a play (`core/playbook.mjs`): the steps, the team that owns each, and
   what counts as proof. The plays come from Arbio's `HOW_WE_WORK.md`, with its "what often goes wrong"
   notes as steps.
4. **Chase.** The system does what is safe to do itself: answers the guest, creates the job, sends the
   ticket, holds a replacement flat. Decisions about money or a move are prepared and wait for a person.
5. **Prove.** The case closes on proof, and only then.

## On site: the guide

`guide.html?case=<id>` is the screen of the person in the flat, in any phone browser:

- **The flat as a plan with pins.** Drawn from the owner's scan or plan photo, or from the unit's own room
  list and area. The pins come from its equipment list ("Router: hallway cupboard, top shelf"), its check-in
  steps and the spots the owner tagged.
- **Where you are, from the live camera.** A frame goes to the decision model about once a second with closed
  questions: which room is this, which of the flat's landmarks are in view, does the view match a tagged
  spot. The answer moves the dot on the plan; between two looks the phone's steps and compass move it.
- **The way there.** A route through the doorways is drawn on the plan and spoken as the next move, with the
  turn first and the distance after it. On arrival the agent says what to do at that spot.
- **Ask anything on the way.** "Where am I?", "How far?", "Say that again", "I'm there", "I can't find it":
  the agent answers from the route, and starts the camera by itself when someone is lost.
- **Proof.** A task that asks for a photo is done only when the photo passes the check.
- **Without the camera** it still works: a tap on the plan, the room you name, or the photo you just took.

## Run it

    cp .env.example .env            # add GEMINI_API_KEY
    npm test                        # no key and no network needed
    node --env-file=.env settled.mjs board              # the board on Saturday 10:00
    node --env-file=.env settled.mjs replay --notes     # the rest of the day, event by event
    npm start                       # the board on http://localhost:8788
    node --env-file=.env tools/score.mjs            # the board at 10:00 against data/answers.json
    node --env-file=.env tools/make-api-docs.mjs    # docs/api.md from the running app

Add `--fake` to any command to use a keyword stand-in for the model (`test/fake.mjs`), for working on the
engine without a key. The 32 tests run this way: no key, no network.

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
| `core/route.mjs` | Doorways between rooms, the route from where you are to the spot, the next move in words |
| `core/home.mjs`, `core/units.mjs`, `core/tickets.mjs` | The owner's kit for a home: spots, the people to call; tickets and who gets them |
| `core/vonage.mjs`, `core/session.mjs`, `core/limit.mjs` | Phone codes, text messages, signed sessions, request limits |
| `core/caselog.mjs`, `core/lookup.mjs` | The case log in ClickHouse; the appliance manual from the web |
| `gateway/` | One WhatsApp address for the shared sandbox, passing each message to the app it belongs to |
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
