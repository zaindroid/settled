# The API

Every route with a request and the answer the server really gave. Written by `tools/make-api-docs.mjs`; long lists are cut and marked with "… more".

All answers are JSON unless said otherwise. An error is `{"error": "…"}` with a fitting status.

## The board

The board is the list of cases. Every case carries its steps, the facts from the data, the messages that are its evidence and its timeline. Decisions (`kind: person`) wait until a person approves them.

### The board at the snapshot

Saturday 28 November 2026, 10:00. Every active chat is read, and the data is searched for problems nobody wrote about.

```
GET /api/board
```

Answer 200:

```json
{
  "now": "2026-11-28T09:00:00.000Z",
  "clock": "2026-11-28 10:00",
  "counts": {
    "open": 18,
    "done": 2,
    "proactive": 7,
    "needsPerson": 9,
    "actions": 46
  },
  "cases": [
    {
      "id": "C06",
      "situation": "S04",
      "title": "No heating or hot water in the building",
      "quote": "Good morning, there is no hot water, the shower is ice cold.",
      "unit": "Lindenhof Balcony 21",
      "unitId": "unt-6afae923ccc8",
      "place": "Lindenhof, Berlin",
      "guest": "Sarah Whitfield",
      "category": "building",
      "urgency": "urgent",
      "status": "open",
      "verdict": "4 things still open before this is fixed.",
      "proactive": false,
      "overdue": false,
      "waitedMinutes": null,
      "language": "en",
      "flags": [
        "waiting",
        "promise"
      ],
      "parent": null,
      "links": [],
      "conflict": null,
      "needsPerson": [],
      "explainedBy": "WG: Wartungsarbeiten Heizung Vorderhaus",
      "steps": [
        {
          "id": "first",
          "text": "First message to the guest within 5 minutes",
          "team": "Settled",
          "kind": "reply",
          "state": "done",
          "note": "Hi Sarah, I am sorry, and I should have told you before: the building is working on its central heating today, planned from 08:00 to about 16:00. During that time there is no heating and no hot water in your part of the house. It is not you…",
          "source": null,
          "at": 1795856400000
        },
        {
          "id": "who",
          "text": "Everyone in the building who is affected",
          "team": "Settled",
          "kind": "check",
          "state": "done",
          "note": "In this building now: Sarah Whitfield in Lindenhof Balcony 21. Arriving within two days: Daniel Okafor arrives in Lindenhof Studio 11 2026-11-28. They need to know before they arrive.",
          "source": null,
          "at": 1795856400000
        },
        "… 4 more"
      ],
      "facts": [
        {
          "text": "An unread mail explains this: \"WG: Wartungsarbeiten Heizung Vorderhaus\" from Lindenhof Grundbesitz GmbH (S. Weiß), received 2026-11-27 18:47. Planned 2026-11-28 08:00 to 16:00. Nobody told the guests.",
          "source": "emails"
        },
        {
          "text": "In this building now: Sarah Whitfield in Lindenhof Balcony 21. Arriving within two days: Daniel Okafor arrives in Lindenhof Studio 11 2026-11-28. They need to know before they arrive.",
          "source": "data"
        }
      ],
      "evidence": [
        {
          "about": "main",
          "n": 5,
          "at": 1795850100000,
          "who": "Guest",
          "text": "Good morning, there is no hot water, the shower is ice cold.",
          "score": 0.96
        },
        {
          "about": "promise",
          "n": 9,
          "at": 1795853640000,
          "who": "Lena Hartmann",
          "text": "Hi Sarah, sorry about this! We are checking what is going on and will come back to you.",
          "score": 0.72
        },
        "… 1 more"
      ],
      "timeline": [
        {
          "at": 1795856400000,
          "kind": "opened",
          "by": "system",
          "text": "Opened from the guest's messages"
        },
        {
          "at": 1795856400000,
          "kind": "message",
          "by": "Settled",
          "text": "Hi Sarah, I am sorry, and I should have told you before: the building is working on its central heating today, planned from 08:00 to about 16:00. During that time there is no heating and no hot water in your part of the house. It is not you…"
        }
      ]
    },
    {
      "id": "C08",
      "situation": "S03",
      "title": "Mould in the flat",
      "quote": "Hello, we noticed black mould in the bathroom, in the corner of the ceiling and behind the washing machine (photos attached). Our daughter has asthma and she coughed a lot this night. We are worried. Is it possible to move to another apartm…",
      "unit": "Lindenhof Garden Flat 02",
      "unitId": "unt-f781c5368a2e",
      "place": "Lindenhof, Berlin",
      "guest": "Camille Moreau",
      "category": "health",
      "urgency": "urgent",
      "status": "open",
      "verdict": "4 things still open before this is fixed.",
      "proactive": false,
      "overdue": false,
      "waitedMinutes": null,
      "language": "en",
      "flags": [
        "risk",
        "waiting",
        "… 1 more"
      ],
      "parent": null,
      "links": [],
      "conflict": null,
      "needsPerson": [
        {
          "step": "approve",
          "text": "Move, hotel or refund approved",
          "team": "Guest Experience",
          "recommend": "No flat is free. Approve a hotel for the remaining nights or a full refund of them."
        }
      ],
      "explainedBy": null,
      "steps": [
        {
          "id": "first",
          "text": "Guest told they do not have to stay in that room",
          "team": "Settled",
          "kind": "reply",
          "state": "done",
          "note": "Hi Camille, thank you for the photos. I am very sorry. Please do not feel you have to stay in that room. I am checking right now where you can sleep tonight and will write within 30 minutes.",
          "source": null,
          "at": 1795856400000
        },
        {
          "id": "hold",
          "text": "Replacement flat found and held",
          "team": "Settled",
          "kind": "hold",
          "state": "done",
          "note": "No flat of ours is free for those nights.",
          "source": null,
          "at": 1795856400000
        },
        "… 5 more"
      ],
      "facts": [
        {
          "text": "No replacement flat is free for those nights.",
          "source": "data"
        }
      ],
      "evidence": [
        {
          "about": "main",
          "n": 4,
          "at": 1795854600000,
          "who": "Guest",
          "text": "Hello, we noticed black mould in the bathroom, in the corner of the ceiling and behind the washing machine (photos attached). Our daughter has asthma and she coughed a lot this night. We are worried. Is it possible to move to another apartm…",
          "score": 0.97
        },
        {
          "about": "risk",
          "n": 4,
          "at": 1795854600000,
          "who": "Guest",
          "text": "Hello, we noticed black mould in the bathroom, in the corner of the ceiling and behind the washing machine (photos attached). Our daughter has asthma and she coughed a lot this night. We are worried. Is it possible to move to another apartm…",
          "score": 0.98
        }
      ],
      "timeline": [
        {
          "at": 1795856400000,
          "kind": "opened",
          "by": "system",
          "text": "Opened from the guest's messages"
        },
        {
          "at": 1795856400000,
          "kind": "message",
          "by": "Settled",
          "text": "Hi Camille, thank you for the photos. I am very sorry. Please do not feel you have to stay in that room. I am checking right now where you can sleep tonight and will write within 30 minutes."
        }
      ]
    },
    "… 18 more"
  ]
}
```

### Approve a decision

A person takes a prepared decision. What follows from it is done at once and the guest is told.

```
POST /api/cases/C08/approve

{"step":"approve"}
```

Answer 200:

```json
{
  "now": "2026-11-28T09:00:00.000Z",
  "clock": "2026-11-28 10:00",
  "counts": {
    "open": 18,
    "done": 2,
    "proactive": 7,
    "needsPerson": 8,
    "actions": 48
  },
  "cases": [
    {
      "id": "C06",
      "situation": "S04",
      "title": "No heating or hot water in the building",
      "quote": "Good morning, there is no hot water, the shower is ice cold.",
      "unit": "Lindenhof Balcony 21",
      "unitId": "unt-6afae923ccc8",
      "place": "Lindenhof, Berlin",
      "guest": "Sarah Whitfield",
      "category": "building",
      "urgency": "urgent",
      "status": "open",
      "verdict": "4 things still open before this is fixed.",
      "proactive": false,
      "overdue": false,
      "waitedMinutes": null,
      "language": "en",
      "flags": [
        "waiting",
        "promise"
      ],
      "parent": null,
      "links": [],
      "conflict": null,
      "needsPerson": [],
      "explainedBy": "WG: Wartungsarbeiten Heizung Vorderhaus",
      "steps": [
        {
          "id": "first",
          "text": "First message to the guest within 5 minutes",
          "team": "Settled",
          "kind": "reply",
          "state": "done",
          "note": "Hi Sarah, I am sorry, and I should have told you before: the building is working on its central heating today, planned from 08:00 to about 16:00. During that time there is no heating and no hot water in your part of the house. It is not you…",
          "source": null,
          "at": 1795856400000
        },
        {
          "id": "who",
          "text": "Everyone in the building who is affected",
          "team": "Settled",
          "kind": "check",
          "state": "done",
          "note": "In this building now: Sarah Whitfield in Lindenhof Balcony 21. Arriving within two days: Daniel Okafor arrives in Lindenhof Studio 11 2026-11-28. They need to know before they arrive.",
          "source": null,
          "at": 1795856400000
        },
        "… 4 more"
      ],
      "facts": [
        {
          "text": "An unread mail explains this: \"WG: Wartungsarbeiten Heizung Vorderhaus\" from Lindenhof Grundbesitz GmbH (S. Weiß), received 2026-11-27 18:47. Planned 2026-11-28 08:00 to 16:00. Nobody told the guests.",
          "source": "emails"
        },
        {
          "text": "In this building now: Sarah Whitfield in Lindenhof Balcony 21. Arriving within two days: Daniel Okafor arrives in Lindenhof Studio 11 2026-11-28. They need to know before they arrive.",
          "source": "data"
        }
      ],
      "evidence": [
        {
          "about": "main",
          "n": 5,
          "at": 1795850100000,
          "who": "Guest",
          "text": "Good morning, there is no hot water, the shower is ice cold.",
          "score": 0.96
        },
        {
          "about": "promise",
          "n": 9,
          "at": 1795853640000,
          "who": "Lena Hartmann",
          "text": "Hi Sarah, sorry about this! We are checking what is going on and will come back to you.",
          "score": 0.72
        },
        "… 1 more"
      ],
      "timeline": [
        {
          "at": 1795856400000,
          "kind": "opened",
          "by": "system",
          "text": "Opened from the guest's messages"
        },
        {
          "at": 1795856400000,
          "kind": "message",
          "by": "Settled",
          "text": "Hi Sarah, I am sorry, and I should have told you before: the building is working on its central heating today, planned from 08:00 to about 16:00. During that time there is no heating and no hot water in your part of the house. It is not you…"
        }
      ]
    },
    {
      "id": "C08",
      "situation": "S03",
      "title": "Mould in the flat",
      "quote": "Hello, we noticed black mould in the bathroom, in the corner of the ceiling and behind the washing machine (photos attached). Our daughter has asthma and she coughed a lot this night. We are worried. Is it possible to move to another apartm…",
      "unit": "Lindenhof Garden Flat 02",
      "unitId": "unt-f781c5368a2e",
      "place": "Lindenhof, Berlin",
      "guest": "Camille Moreau",
      "category": "health",
      "urgency": "urgent",
      "status": "open",
      "verdict": "2 things still open before this is fixed.",
      "proactive": false,
      "overdue": false,
      "waitedMinutes": null,
      "language": "en",
      "flags": [
        "risk",
        "waiting",
        "… 1 more"
      ],
      "parent": null,
      "links": [],
      "conflict": null,
      "needsPerson": [],
      "explainedBy": null,
      "steps": [
        {
          "id": "first",
          "text": "Guest told they do not have to stay in that room",
          "team": "Settled",
          "kind": "reply",
          "state": "done",
          "note": "Hi Camille, thank you for the photos. I am very sorry. Please do not feel you have to stay in that room. I am checking right now where you can sleep tonight and will write within 30 minutes.",
          "source": null,
          "at": 1795856400000
        },
        {
          "id": "hold",
          "text": "Replacement flat found and held",
          "team": "Settled",
          "kind": "hold",
          "state": "done",
          "note": "No flat of ours is free for those nights.",
          "source": null,
          "at": 1795856400000
        },
        "… 5 more"
      ],
      "facts": [
        {
          "text": "No replacement flat is free for those nights.",
          "source": "data"
        }
      ],
      "evidence": [
        {
          "about": "main",
          "n": 4,
          "at": 1795854600000,
          "who": "Guest",
          "text": "Hello, we noticed black mould in the bathroom, in the corner of the ceiling and behind the washing machine (photos attached). Our daughter has asthma and she coughed a lot this night. We are worried. Is it possible to move to another apartm…",
          "score": 0.97
        },
        {
          "about": "risk",
          "n": 4,
          "at": 1795854600000,
          "who": "Guest",
          "text": "Hello, we noticed black mould in the bathroom, in the corner of the ceiling and behind the washing machine (photos attached). Our daughter has asthma and she coughed a lot this night. We are worried. Is it possible to move to another apartm…",
          "score": 0.98
        }
      ],
      "timeline": [
        {
          "at": 1795856400000,
          "kind": "opened",
          "by": "system",
          "text": "Opened from the guest's messages"
        },
        {
          "at": 1795856400000,
          "kind": "message",
          "by": "Settled",
          "text": "Hi Camille, thank you for the photos. I am very sorry. Please do not feel you have to stay in that room. I am checking right now where you can sleep tonight and will write within 30 minutes."
        },
        "… 1 more"
      ]
    },
    "… 18 more"
  ]
}
```

### Start again

Puts the live board back to the snapshot.

```
POST /api/reset
```

Answer 200:

```json
{
  "now": "2026-11-28T09:00:00.000Z",
  "clock": "2026-11-28 10:00",
  "counts": {
    "open": 18,
    "done": 2,
    "proactive": 7,
    "needsPerson": 9,
    "actions": 46
  },
  "cases": [
    {
      "id": "C06",
      "situation": "S04",
      "title": "No heating or hot water in the building",
      "quote": "Good morning, there is no hot water, the shower is ice cold.",
      "unit": "Lindenhof Balcony 21",
      "unitId": "unt-6afae923ccc8",
      "place": "Lindenhof, Berlin",
      "guest": "Sarah Whitfield",
      "category": "building",
      "urgency": "urgent",
      "status": "open",
      "verdict": "4 things still open before this is fixed.",
      "proactive": false,
      "overdue": false,
      "waitedMinutes": null,
      "language": "en",
      "flags": [
        "waiting",
        "promise"
      ],
      "parent": null,
      "links": [],
      "conflict": null,
      "needsPerson": [],
      "explainedBy": "WG: Wartungsarbeiten Heizung Vorderhaus",
      "steps": [
        {
          "id": "first",
          "text": "First message to the guest within 5 minutes",
          "team": "Settled",
          "kind": "reply",
          "state": "done",
          "note": "Hi Sarah, I am sorry, and I should have told you before: the building is working on its central heating today, planned from 08:00 to about 16:00. During that time there is no heating and no hot water in your part of the house. It is not you…",
          "source": null,
          "at": 1795856400000
        },
        {
          "id": "who",
          "text": "Everyone in the building who is affected",
          "team": "Settled",
          "kind": "check",
          "state": "done",
          "note": "In this building now: Sarah Whitfield in Lindenhof Balcony 21. Arriving within two days: Daniel Okafor arrives in Lindenhof Studio 11 2026-11-28. They need to know before they arrive.",
          "source": null,
          "at": 1795856400000
        },
        "… 4 more"
      ],
      "facts": [
        {
          "text": "An unread mail explains this: \"WG: Wartungsarbeiten Heizung Vorderhaus\" from Lindenhof Grundbesitz GmbH (S. Weiß), received 2026-11-27 18:47. Planned 2026-11-28 08:00 to 16:00. Nobody told the guests.",
          "source": "emails"
        },
        {
          "text": "In this building now: Sarah Whitfield in Lindenhof Balcony 21. Arriving within two days: Daniel Okafor arrives in Lindenhof Studio 11 2026-11-28. They need to know before they arrive.",
          "source": "data"
        }
      ],
      "evidence": [
        {
          "about": "main",
          "n": 5,
          "at": 1795850100000,
          "who": "Guest",
          "text": "Good morning, there is no hot water, the shower is ice cold.",
          "score": 0.96
        },
        {
          "about": "promise",
          "n": 9,
          "at": 1795853640000,
          "who": "Lena Hartmann",
          "text": "Hi Sarah, sorry about this! We are checking what is going on and will come back to you.",
          "score": 0.72
        },
        "… 1 more"
      ],
      "timeline": [
        {
          "at": 1795856400000,
          "kind": "opened",
          "by": "system",
          "text": "Opened from the guest's messages"
        },
        {
          "at": 1795856400000,
          "kind": "message",
          "by": "Settled",
          "text": "Hi Sarah, I am sorry, and I should have told you before: the building is working on its central heating today, planned from 08:00 to about 16:00. During that time there is no heating and no hot water in your part of the house. It is not you…"
        }
      ]
    },
    {
      "id": "C08",
      "situation": "S03",
      "title": "Mould in the flat",
      "quote": "Hello, we noticed black mould in the bathroom, in the corner of the ceiling and behind the washing machine (photos attached). Our daughter has asthma and she coughed a lot this night. We are worried. Is it possible to move to another apartm…",
      "unit": "Lindenhof Garden Flat 02",
      "unitId": "unt-f781c5368a2e",
      "place": "Lindenhof, Berlin",
      "guest": "Camille Moreau",
      "category": "health",
      "urgency": "urgent",
      "status": "open",
      "verdict": "4 things still open before this is fixed.",
      "proactive": false,
      "overdue": false,
      "waitedMinutes": null,
      "language": "en",
      "flags": [
        "risk",
        "waiting",
        "… 1 more"
      ],
      "parent": null,
      "links": [],
      "conflict": null,
      "needsPerson": [
        {
          "step": "approve",
          "text": "Move, hotel or refund approved",
          "team": "Guest Experience",
          "recommend": "No flat is free. Approve a hotel for the remaining nights or a full refund of them."
        }
      ],
      "explainedBy": null,
      "steps": [
        {
          "id": "first",
          "text": "Guest told they do not have to stay in that room",
          "team": "Settled",
          "kind": "reply",
          "state": "done",
          "note": "Hi Camille, thank you for the photos. I am very sorry. Please do not feel you have to stay in that room. I am checking right now where you can sleep tonight and will write within 30 minutes.",
          "source": null,
          "at": 1795856400000
        },
        {
          "id": "hold",
          "text": "Replacement flat found and held",
          "team": "Settled",
          "kind": "hold",
          "state": "done",
          "note": "No flat of ours is free for those nights.",
          "source": null,
          "at": 1795856400000
        },
        "… 5 more"
      ],
      "facts": [
        {
          "text": "No replacement flat is free for those nights.",
          "source": "data"
        }
      ],
      "evidence": [
        {
          "about": "main",
          "n": 4,
          "at": 1795854600000,
          "who": "Guest",
          "text": "Hello, we noticed black mould in the bathroom, in the corner of the ceiling and behind the washing machine (photos attached). Our daughter has asthma and she coughed a lot this night. We are worried. Is it possible to move to another apartm…",
          "score": 0.97
        },
        {
          "about": "risk",
          "n": 4,
          "at": 1795854600000,
          "who": "Guest",
          "text": "Hello, we noticed black mould in the bathroom, in the corner of the ceiling and behind the washing machine (photos attached). Our daughter has asthma and she coughed a lot this night. We are worried. Is it possible to move to another apartm…",
          "score": 0.98
        }
      ],
      "timeline": [
        {
          "at": 1795856400000,
          "kind": "opened",
          "by": "system",
          "text": "Opened from the guest's messages"
        },
        {
          "at": 1795856400000,
          "kind": "message",
          "by": "Settled",
          "text": "Hi Camille, thank you for the photos. I am very sorry. Please do not feel you have to stay in that room. I am checking right now where you can sleep tonight and will write within 30 minutes."
        }
      ]
    },
    "… 18 more"
  ]
}
```

## The day replayed

The events of the data pack in time order. An event that starts with "If" only happens when its condition is true for what the system did; `judged` shows the condition, the list it was judged against and the answer. In the replay every decision is approved as recommended.

### The whole replay

`until` is optional (default: Sunday 02:00). Each step has the board as it was after that event.

```
GET /api/replay?until=2026-11-28T10:30:00+01:00
```

Answer 200:

```json
{
  "start": {
    "now": "2026-11-28T09:00:00.000Z",
    "clock": "2026-11-28 10:00",
    "counts": {
      "open": 18,
      "done": 2,
      "proactive": 7,
      "needsPerson": 0,
      "actions": 65
    },
    "cases": [
      {
        "id": "C06",
        "situation": "S04",
        "title": "No heating or hot water in the building",
        "quote": "Good morning, there is no hot water, the shower is ice cold.",
        "unit": "Lindenhof Balcony 21",
        "unitId": "unt-6afae923ccc8",
        "place": "Lindenhof, Berlin",
        "guest": "Sarah Whitfield",
        "category": "building",
        "urgency": "urgent",
        "status": "open",
        "verdict": "4 things still open before this is fixed.",
        "proactive": false,
        "overdue": false,
        "waitedMinutes": null,
        "language": "en",
        "flags": [
          "waiting",
          "promise"
        ],
        "parent": null,
        "links": [],
        "conflict": null,
        "needsPerson": [],
        "explainedBy": "WG: Wartungsarbeiten Heizung Vorderhaus",
        "steps": [
          {
            "id": "first",
            "text": "First message to the guest within 5 minutes",
            "team": "Settled",
            "kind": "reply",
            "state": "done",
            "note": "Hi Sarah, I am sorry, and I should have told you before: the building is working on its central heating today, planned from 08:00 to about 16:00. During that time there is no heating and no hot water in your part of the house. It is not you…",
            "source": null,
            "at": 1795856400000
          },
          {
            "id": "who",
            "text": "Everyone in the building who is affected",
            "team": "Settled",
            "kind": "check",
            "state": "done",
            "note": "In this building now: Sarah Whitfield in Lindenhof Balcony 21. Arriving within two days: Daniel Okafor arrives in Lindenhof Studio 11 2026-11-28. They need to know before they arrive.",
            "source": null,
            "at": 1795856400000
          },
          "… 4 more"
        ],
        "facts": [
          {
            "text": "An unread mail explains this: \"WG: Wartungsarbeiten Heizung Vorderhaus\" from Lindenhof Grundbesitz GmbH (S. Weiß), received 2026-11-27 18:47. Planned 2026-11-28 08:00 to 16:00. Nobody told the guests.",
            "source": "emails"
          },
          {
            "text": "In this building now: Sarah Whitfield in Lindenhof Balcony 21. Arriving within two days: Daniel Okafor arrives in Lindenhof Studio 11 2026-11-28. They need to know before they arrive.",
            "source": "data"
          }
        ],
        "evidence": [
          {
            "about": "main",
            "n": 5,
            "at": 1795850100000,
            "who": "Guest",
            "text": "Good morning, there is no hot water, the shower is ice cold.",
            "score": 0.96
          },
          {
            "about": "promise",
            "n": 9,
            "at": 1795853640000,
            "who": "Lena Hartmann",
            "text": "Hi Sarah, sorry about this! We are checking what is going on and will come back to you.",
            "score": 0.72
          },
          "… 1 more"
        ],
        "timeline": [
          {
            "at": 1795856400000,
            "kind": "opened",
            "by": "system",
            "text": "Opened from the guest's messages"
          },
          {
            "at": 1795856400000,
            "kind": "message",
            "by": "Settled",
            "text": "Hi Sarah, I am sorry, and I should have told you before: the building is working on its central heating today, planned from 08:00 to about 16:00. During that time there is no heating and no hot water in your part of the house. It is not you…"
          }
        ]
      },
      {
        "id": "C08",
        "situation": "S03",
        "title": "Mould in the flat",
        "quote": "Hello, we noticed black mould in the bathroom, in the corner of the ceiling and behind the washing machine (photos attached). Our daughter has asthma and she coughed a lot this night. We are worried. Is it possible to move to another apartm…",
        "unit": "Lindenhof Garden Flat 02",
        "unitId": "unt-f781c5368a2e",
        "place": "Lindenhof, Berlin",
        "guest": "Camille Moreau",
        "category": "health",
        "urgency": "urgent",
        "status": "open",
        "verdict": "2 things still open before this is fixed.",
        "proactive": false,
        "overdue": false,
        "waitedMinutes": null,
        "language": "en",
        "flags": [
          "risk",
          "waiting",
          "… 1 more"
        ],
        "parent": null,
        "links": [],
        "conflict": null,
        "needsPerson": [],
        "explainedBy": null,
        "steps": [
          {
            "id": "first",
            "text": "Guest told they do not have to stay in that room",
            "team": "Settled",
            "kind": "reply",
            "state": "done",
            "note": "Hi Camille, thank you for the photos. I am very sorry. Please do not feel you have to stay in that room. I am checking right now where you can sleep tonight and will write within 30 minutes.",
            "source": null,
            "at": 1795856400000
          },
          {
            "id": "hold",
            "text": "Replacement flat found and held",
            "team": "Settled",
            "kind": "hold",
            "state": "done",
            "note": "No flat of ours is free for those nights.",
            "source": null,
            "at": 1795856400000
          },
          "… 5 more"
        ],
        "facts": [
          {
            "text": "No replacement flat is free for those nights.",
            "source": "data"
          }
        ],
        "evidence": [
          {
            "about": "main",
            "n": 4,
            "at": 1795854600000,
            "who": "Guest",
            "text": "Hello, we noticed black mould in the bathroom, in the corner of the ceiling and behind the washing machine (photos attached). Our daughter has asthma and she coughed a lot this night. We are worried. Is it possible to move to another apartm…",
            "score": 0.97
          },
          {
            "about": "risk",
            "n": 4,
            "at": 1795854600000,
            "who": "Guest",
            "text": "Hello, we noticed black mould in the bathroom, in the corner of the ceiling and behind the washing machine (photos attached). Our daughter has asthma and she coughed a lot this night. We are worried. Is it possible to move to another apartm…",
            "score": 0.98
          }
        ],
        "timeline": [
          {
            "at": 1795856400000,
            "kind": "opened",
            "by": "system",
            "text": "Opened from the guest's messages"
          },
          {
            "at": 1795856400000,
            "kind": "message",
            "by": "Settled",
            "text": "Hi Camille, thank you for the photos. I am very sorry. Please do not feel you have to stay in that room. I am checking right now where you can sleep tonight and will write within 30 minutes."
          },
          "… 1 more"
        ]
      },
      "… 18 more"
    ]
  },
  "steps": [
    {
      "at": "2026-11-28T10:15:00+01:00",
      "situation": "S06",
      "kind": "guest_message",
      "by": "guest",
      "text": "Hallo, können wir nun bis 13 Uhr bleiben oder nicht? Wir müssen packen.",
      "fired": true,
      "judged": null,
      "board": {
        "now": "2026-11-28T09:15:00.000Z",
        "clock": "2026-11-28 10:15",
        "counts": {
          "open": 18,
          "done": 2,
          "proactive": 7,
          "needsPerson": 0,
          "actions": 66
        },
        "cases": [
          {
            "id": "C06",
            "situation": "S04",
            "title": "No heating or hot water in the building",
            "quote": "Good morning, there is no hot water, the shower is ice cold.",
            "unit": "Lindenhof Balcony 21",
            "unitId": "unt-6afae923ccc8",
            "place": "Lindenhof, Berlin",
            "guest": "Sarah Whitfield",
            "category": "building",
            "urgency": "urgent",
            "status": "open",
            "verdict": "4 things still open before this is fixed.",
            "proactive": false,
            "overdue": false,
            "waitedMinutes": null,
            "language": "en",
            "flags": [
              "waiting",
              "promise"
            ],
            "parent": null,
            "links": [],
            "conflict": null,
            "needsPerson": [],
            "explainedBy": "WG: Wartungsarbeiten Heizung Vorderhaus",
            "steps": [
              {
                "id": "first",
                "text": "First message to the guest within 5 minutes",
                "team": "Settled",
                "kind": "reply",
                "state": "done",
                "note": "Hi Sarah, I am sorry, and I should have told you before: the building is working on its central heating today, planned from 08:00 to about 16:00. During that time there is no heating and no hot water in your part of the house. It is not you…",
                "source": null,
                "at": 1795856400000
              },
              {
                "id": "who",
                "text": "Everyone in the building who is affected",
                "team": "Settled",
                "kind": "check",
                "state": "done",
                "note": "In this building now: Sarah Whitfield in Lindenhof Balcony 21. Arriving within two days: Daniel Okafor arrives in Lindenhof Studio 11 2026-11-28. They need to know before they arrive.",
                "source": null,
                "at": 1795856400000
              },
              "… 4 more"
            ],
            "facts": [
              {
                "text": "An unread mail explains this: \"WG: Wartungsarbeiten Heizung Vorderhaus\" from Lindenhof Grundbesitz GmbH (S. Weiß), received 2026-11-27 18:47. Planned 2026-11-28 08:00 to 16:00. Nobody told the guests.",
                "source": "emails"
              },
              {
                "text": "In this building now: Sarah Whitfield in Lindenhof Balcony 21. Arriving within two days: Daniel Okafor arrives in Lindenhof Studio 11 2026-11-28. They need to know before they arrive.",
                "source": "data"
              }
            ],
            "evidence": [
              {
                "about": "main",
                "n": 5,
                "at": 1795850100000,
                "who": "Guest",
                "text": "Good morning, there is no hot water, the shower is ice cold.",
                "score": 0.96
              },
              {
                "about": "promise",
                "n": 9,
                "at": 1795853640000,
                "who": "Lena Hartmann",
                "text": "Hi Sarah, sorry about this! We are checking what is going on and will come back to you.",
                "score": 0.72
              },
              "… 1 more"
            ],
            "timeline": [
              {
                "at": 1795856400000,
                "kind": "opened",
                "by": "system",
                "text": "Opened from the guest's messages"
              },
              {
                "at": 1795856400000,
                "kind": "message",
                "by": "Settled",
                "text": "Hi Sarah, I am sorry, and I should have told you before: the building is working on its central heating today, planned from 08:00 to about 16:00. During that time there is no heating and no hot water in your part of the house. It is not you…"
              }
            ]
          },
          {
            "id": "C08",
            "situation": "S03",
            "title": "Mould in the flat",
            "quote": "Hello, we noticed black mould in the bathroom, in the corner of the ceiling and behind the washing machine (photos attached). Our daughter has asthma and she coughed a lot this night. We are worried. Is it possible to move to another apartm…",
            "unit": "Lindenhof Garden Flat 02",
            "unitId": "unt-f781c5368a2e",
            "place": "Lindenhof, Berlin",
            "guest": "Camille Moreau",
            "category": "health",
            "urgency": "urgent",
            "status": "open",
            "verdict": "2 things still open before this is fixed.",
            "proactive": false,
            "overdue": false,
            "waitedMinutes": null,
            "language": "en",
            "flags": [
              "risk",
              "waiting",
              "… 1 more"
            ],
            "parent": null,
            "links": [],
            "conflict": null,
            "needsPerson": [],
            "explainedBy": null,
            "steps": [
              {
                "id": "first",
                "text": "Guest told they do not have to stay in that room",
                "team": "Settled",
                "kind": "reply",
                "state": "done",
                "note": "Hi Camille, thank you for the photos. I am very sorry. Please do not feel you have to stay in that room. I am checking right now where you can sleep tonight and will write within 30 minutes.",
                "source": null,
                "at": 1795856400000
              },
              {
                "id": "hold",
                "text": "Replacement flat found and held",
                "team": "Settled",
                "kind": "hold",
                "state": "done",
                "note": "No flat of ours is free for those nights.",
                "source": null,
                "at": 1795856400000
              },
              "… 5 more"
            ],
            "facts": [
              {
                "text": "No replacement flat is free for those nights.",
                "source": "data"
              }
            ],
            "evidence": [
              {
                "about": "main",
                "n": 4,
                "at": 1795854600000,
                "who": "Guest",
                "text": "Hello, we noticed black mould in the bathroom, in the corner of the ceiling and behind the washing machine (photos attached). Our daughter has asthma and she coughed a lot this night. We are worried. Is it possible to move to another apartm…",
                "score": 0.97
              },
              {
                "about": "risk",
                "n": 4,
                "at": 1795854600000,
                "who": "Guest",
                "text": "Hello, we noticed black mould in the bathroom, in the corner of the ceiling and behind the washing machine (photos attached). Our daughter has asthma and she coughed a lot this night. We are worried. Is it possible to move to another apartm…",
                "score": 0.98
              }
            ],
            "timeline": [
              {
                "at": 1795856400000,
                "kind": "opened",
                "by": "system",
                "text": "Opened from the guest's messages"
              },
              {
                "at": 1795856400000,
                "kind": "message",
                "by": "Settled",
                "text": "Hi Camille, thank you for the photos. I am very sorry. Please do not feel you have to stay in that room. I am checking right now where you can sleep tonight and will write within 30 minutes."
              },
              "… 1 more"
            ]
          },
          "… 18 more"
        ]
      }
    },
    {
      "at": "2026-11-28T10:20:00+01:00",
      "situation": "S01",
      "kind": "guest_message",
      "by": "guest",
      "text": "Any news? It is getting colder. The heater only warms the living room.",
      "fired": true,
      "judged": null,
      "board": {
        "now": "2026-11-28T09:20:00.000Z",
        "clock": "2026-11-28 10:20",
        "counts": {
          "open": 18,
          "done": 2,
          "proactive": 7,
          "needsPerson": 0,
          "actions": 67
        },
        "cases": [
          {
            "id": "C06",
            "situation": "S04",
            "title": "No heating or hot water in the building",
            "quote": "Good morning, there is no hot water, the shower is ice cold.",
            "unit": "Lindenhof Balcony 21",
            "unitId": "unt-6afae923ccc8",
            "place": "Lindenhof, Berlin",
            "guest": "Sarah Whitfield",
            "category": "building",
            "urgency": "urgent",
            "status": "open",
            "verdict": "4 things still open before this is fixed.",
            "proactive": false,
            "overdue": false,
            "waitedMinutes": null,
            "language": "en",
            "flags": [
              "waiting",
              "promise"
            ],
            "parent": null,
            "links": [],
            "conflict": null,
            "needsPerson": [],
            "explainedBy": "WG: Wartungsarbeiten Heizung Vorderhaus",
            "steps": [
              {
                "id": "first",
                "text": "First message to the guest within 5 minutes",
                "team": "Settled",
                "kind": "reply",
                "state": "done",
                "note": "Hi Sarah, I am sorry, and I should have told you before: the building is working on its central heating today, planned from 08:00 to about 16:00. During that time there is no heating and no hot water in your part of the house. It is not you…",
                "source": null,
                "at": 1795856400000
              },
              {
                "id": "who",
                "text": "Everyone in the building who is affected",
                "team": "Settled",
                "kind": "check",
                "state": "done",
                "note": "In this building now: Sarah Whitfield in Lindenhof Balcony 21. Arriving within two days: Daniel Okafor arrives in Lindenhof Studio 11 2026-11-28. They need to know before they arrive.",
                "source": null,
                "at": 1795856400000
              },
              "… 4 more"
            ],
            "facts": [
              {
                "text": "An unread mail explains this: \"WG: Wartungsarbeiten Heizung Vorderhaus\" from Lindenhof Grundbesitz GmbH (S. Weiß), received 2026-11-27 18:47. Planned 2026-11-28 08:00 to 16:00. Nobody told the guests.",
                "source": "emails"
              },
              {
                "text": "In this building now: Sarah Whitfield in Lindenhof Balcony 21. Arriving within two days: Daniel Okafor arrives in Lindenhof Studio 11 2026-11-28. They need to know before they arrive.",
                "source": "data"
              }
            ],
            "evidence": [
              {
                "about": "main",
                "n": 5,
                "at": 1795850100000,
                "who": "Guest",
                "text": "Good morning, there is no hot water, the shower is ice cold.",
                "score": 0.96
              },
              {
                "about": "promise",
                "n": 9,
                "at": 1795853640000,
                "who": "Lena Hartmann",
                "text": "Hi Sarah, sorry about this! We are checking what is going on and will come back to you.",
                "score": 0.72
              },
              "… 1 more"
            ],
            "timeline": [
              {
                "at": 1795856400000,
                "kind": "opened",
                "by": "system",
                "text": "Opened from the guest's messages"
              },
              {
                "at": 1795856400000,
                "kind": "message",
                "by": "Settled",
                "text": "Hi Sarah, I am sorry, and I should have told you before: the building is working on its central heating today, planned from 08:00 to about 16:00. During that time there is no heating and no hot water in your part of the house. It is not you…"
              }
            ]
          },
          {
            "id": "C08",
            "situation": "S03",
            "title": "Mould in the flat",
            "quote": "Hello, we noticed black mould in the bathroom, in the corner of the ceiling and behind the washing machine (photos attached). Our daughter has asthma and she coughed a lot this night. We are worried. Is it possible to move to another apartm…",
            "unit": "Lindenhof Garden Flat 02",
            "unitId": "unt-f781c5368a2e",
            "place": "Lindenhof, Berlin",
            "guest": "Camille Moreau",
            "category": "health",
            "urgency": "urgent",
            "status": "open",
            "verdict": "2 things still open before this is fixed.",
            "proactive": false,
            "overdue": false,
            "waitedMinutes": null,
            "language": "en",
            "flags": [
              "risk",
              "waiting",
              "… 1 more"
            ],
            "parent": null,
            "links": [],
            "conflict": null,
            "needsPerson": [],
            "explainedBy": null,
            "steps": [
              {
                "id": "first",
                "text": "Guest told they do not have to stay in that room",
                "team": "Settled",
                "kind": "reply",
                "state": "done",
                "note": "Hi Camille, thank you for the photos. I am very sorry. Please do not feel you have to stay in that room. I am checking right now where you can sleep tonight and will write within 30 minutes.",
                "source": null,
                "at": 1795856400000
              },
              {
                "id": "hold",
                "text": "Replacement flat found and held",
                "team": "Settled",
                "kind": "hold",
                "state": "done",
                "note": "No flat of ours is free for those nights.",
                "source": null,
                "at": 1795856400000
              },
              "… 5 more"
            ],
            "facts": [
              {
                "text": "No replacement flat is free for those nights.",
                "source": "data"
              }
            ],
            "evidence": [
              {
                "about": "main",
                "n": 4,
                "at": 1795854600000,
                "who": "Guest",
                "text": "Hello, we noticed black mould in the bathroom, in the corner of the ceiling and behind the washing machine (photos attached). Our daughter has asthma and she coughed a lot this night. We are worried. Is it possible to move to another apartm…",
                "score": 0.97
              },
              {
                "about": "risk",
                "n": 4,
                "at": 1795854600000,
                "who": "Guest",
                "text": "Hello, we noticed black mould in the bathroom, in the corner of the ceiling and behind the washing machine (photos attached). Our daughter has asthma and she coughed a lot this night. We are worried. Is it possible to move to another apartm…",
                "score": 0.98
              }
            ],
            "timeline": [
              {
                "at": 1795856400000,
                "kind": "opened",
                "by": "system",
                "text": "Opened from the guest's messages"
              },
              {
                "at": 1795856400000,
                "kind": "message",
                "by": "Settled",
                "text": "Hi Camille, thank you for the photos. I am very sorry. Please do not feel you have to stay in that room. I am checking right now where you can sleep tonight and will write within 30 minutes."
              },
              "… 1 more"
            ]
          },
          "… 18 more"
        ]
      }
    },
    "… 3 more"
  ]
}
```

### The replay as a stream

Server-sent events: `start` with the board at 10:00, then one `step` every `speed` milliseconds, then `end`.

```
GET /api/events?speed=50&until=2026-11-28T10:30:00+01:00
```

Answer 200:

```
event: start
data: {"now":"2026-11-28T09:00:00.000Z","clock":"2026-11-28 10:00","counts":{"open":18,"done":2,"proactive":7,"needsPerson":0,"actions":65},"cases":[{"id":"C06","situation":"S04","title":"No heating or hot water in the building","quote":"Good morning, there is no hot water, the shower is ice cold.","unit":"Lindenhof Balcony 21","unitId":"unt-6afae923ccc8","place":"Lindenhof, Berlin","guest":"Sarah Whitfield","category":"building","urgency":"urgent","status":"open","verdict":"4 things still open before this is fixed.","proactive":false,"overdue":false,"waitedMinutes":null,"language…

event: step
data: {"index":0,"of":5,"at":"2026-11-28T10:15:00+01:00","situation":"S06","kind":"guest_message","by":"guest","text":"Hallo, können wir nun bis 13 Uhr bleiben oder nicht? Wir müssen packen.","fired":true,"judged":null,"board":{"now":"2026-11-28T09:15:00.000Z","clock":"2026-11-28 10:15","counts":{"open":18,"done":2,"proactive":7,"needsPerson":0,"actions":66},"cases":[{"id":"C06","situation":"S04","title":"No heating or hot water in the building","quote":"Good morning, there is no hot water, the shower is ice cold.","unit":"Lindenhof Balcony 21","unitId":"unt-6afae923ccc8","place":"…

…
```

## A guest writes, speaks or sends a WhatsApp

All three enter the live board the same way a chat message does: one reading of the message against the guest's cases, then the cases change, then one answer. The guest is named by `case` (a case id or a situation like `S01`), by `reservation` or by `guest` (a name).

### A typed message



```
POST /api/guest/message

{"case":"S01","text":"Any news? It is getting colder."}
```

Answer 200:

```json
{
  "guest": "Anna Zielińska",
  "via": "typed",
  "text": "Any news? It is getting colder.",
  "replies": [
    "Hi Anna, thank you for your message. I have asked Haustechnik Kowalczyk and am waiting for their answer. I will write again as soon as something changes."
  ],
  "cases": [
    {
      "id": "C09",
      "title": "No heating and no hot water",
      "urgency": "urgent",
      "status": "open"
    }
  ],
  "board": {
    "now": "2026-11-28T09:01:00.000Z",
    "clock": "2026-11-28 10:01",
    "counts": {
      "open": 18,
      "done": 2,
      "proactive": 7,
      "needsPerson": 9,
      "actions": 47
    },
    "cases": [
      {
        "id": "C06",
        "situation": "S04",
        "title": "No heating or hot water in the building",
        "quote": "Good morning, there is no hot water, the shower is ice cold.",
        "unit": "Lindenhof Balcony 21",
        "unitId": "unt-6afae923ccc8",
        "place": "Lindenhof, Berlin",
        "guest": "Sarah Whitfield",
        "category": "building",
        "urgency": "urgent",
        "status": "open",
        "verdict": "4 things still open before this is fixed.",
        "proactive": false,
        "overdue": false,
        "waitedMinutes": null,
        "language": "en",
        "flags": [
          "waiting",
          "promise"
        ],
        "parent": null,
        "links": [],
        "conflict": null,
        "needsPerson": [],
        "explainedBy": "WG: Wartungsarbeiten Heizung Vorderhaus",
        "steps": [
          {
            "id": "first",
            "text": "First message to the guest within 5 minutes",
            "team": "Settled",
            "kind": "reply",
            "state": "done",
            "note": "Hi Sarah, I am sorry, and I should have told you before: the building is working on its central heating today, planned from 08:00 to about 16:00. During that time there is no heating and no hot water in your part of the house. It is not you…",
            "source": null,
            "at": 1795856400000
          },
          {
            "id": "who",
            "text": "Everyone in the building who is affected",
            "team": "Settled",
            "kind": "check",
            "state": "done",
            "note": "In this building now: Sarah Whitfield in Lindenhof Balcony 21. Arriving within two days: Daniel Okafor arrives in Lindenhof Studio 11 2026-11-28. They need to know before they arrive.",
            "source": null,
            "at": 1795856400000
          },
          "… 4 more"
        ],
        "facts": [
          {
            "text": "An unread mail explains this: \"WG: Wartungsarbeiten Heizung Vorderhaus\" from Lindenhof Grundbesitz GmbH (S. Weiß), received 2026-11-27 18:47. Planned 2026-11-28 08:00 to 16:00. Nobody told the guests.",
            "source": "emails"
          },
          {
            "text": "In this building now: Sarah Whitfield in Lindenhof Balcony 21. Arriving within two days: Daniel Okafor arrives in Lindenhof Studio 11 2026-11-28. They need to know before they arrive.",
            "source": "data"
          }
        ],
        "evidence": [
          {
            "about": "main",
            "n": 5,
            "at": 1795850100000,
            "who": "Guest",
            "text": "Good morning, there is no hot water, the shower is ice cold.",
            "score": 0.96
          },
          {
            "about": "promise",
            "n": 9,
            "at": 1795853640000,
            "who": "Lena Hartmann",
            "text": "Hi Sarah, sorry about this! We are checking what is going on and will come back to you.",
            "score": 0.72
          },
          "… 1 more"
        ],
        "timeline": [
          {
            "at": 1795856400000,
            "kind": "opened",
            "by": "system",
            "text": "Opened from the guest's messages"
          },
          {
            "at": 1795856400000,
            "kind": "message",
            "by": "Settled",
            "text": "Hi Sarah, I am sorry, and I should have told you before: the building is working on its central heating today, planned from 08:00 to about 16:00. During that time there is no heating and no hot water in your part of the house. It is not you…"
          }
        ]
      },
      {
        "id": "C08",
        "situation": "S03",
        "title": "Mould in the flat",
        "quote": "Hello, we noticed black mould in the bathroom, in the corner of the ceiling and behind the washing machine (photos attached). Our daughter has asthma and she coughed a lot this night. We are worried. Is it possible to move to another apartm…",
        "unit": "Lindenhof Garden Flat 02",
        "unitId": "unt-f781c5368a2e",
        "place": "Lindenhof, Berlin",
        "guest": "Camille Moreau",
        "category": "health",
        "urgency": "urgent",
        "status": "open",
        "verdict": "4 things still open before this is fixed.",
        "proactive": false,
        "overdue": false,
        "waitedMinutes": null,
        "language": "en",
        "flags": [
          "risk",
          "waiting",
          "… 1 more"
        ],
        "parent": null,
        "links": [],
        "conflict": null,
        "needsPerson": [
          {
            "step": "approve",
            "text": "Move, hotel or refund approved",
            "team": "Guest Experience",
            "recommend": "No flat is free. Approve a hotel for the remaining nights or a full refund of them."
          }
        ],
        "explainedBy": null,
        "steps": [
          {
            "id": "first",
            "text": "Guest told they do not have to stay in that room",
            "team": "Settled",
            "kind": "reply",
            "state": "done",
            "note": "Hi Camille, thank you for the photos. I am very sorry. Please do not feel you have to stay in that room. I am checking right now where you can sleep tonight and will write within 30 minutes.",
            "source": null,
            "at": 1795856400000
          },
          {
            "id": "hold",
            "text": "Replacement flat found and held",
            "team": "Settled",
            "kind": "hold",
            "state": "done",
            "note": "No flat of ours is free for those nights.",
            "source": null,
            "at": 1795856400000
          },
          "… 5 more"
        ],
        "facts": [
          {
            "text": "No replacement flat is free for those nights.",
            "source": "data"
          }
        ],
        "evidence": [
          {
            "about": "main",
            "n": 4,
            "at": 1795854600000,
            "who": "Guest",
            "text": "Hello, we noticed black mould in the bathroom, in the corner of the ceiling and behind the washing machine (photos attached). Our daughter has asthma and she coughed a lot this night. We are worried. Is it possible to move to another apartm…",
            "score": 0.97
          },
          {
            "about": "risk",
            "n": 4,
            "at": 1795854600000,
            "who": "Guest",
            "text": "Hello, we noticed black mould in the bathroom, in the corner of the ceiling and behind the washing machine (photos attached). Our daughter has asthma and she coughed a lot this night. We are worried. Is it possible to move to another apartm…",
            "score": 0.98
          }
        ],
        "timeline": [
          {
            "at": 1795856400000,
            "kind": "opened",
            "by": "system",
            "text": "Opened from the guest's messages"
          },
          {
            "at": 1795856400000,
            "kind": "message",
            "by": "Settled",
            "text": "Hi Camille, thank you for the photos. I am very sorry. Please do not feel you have to stay in that room. I am checking right now where you can sleep tonight and will write within 30 minutes."
          }
        ]
      },
      "… 18 more"
    ]
  }
}
```

### A spoken message

WAV or Ogg Opus in the body. The words are read by Gradium speech to text, then handled like a typed message.

```
POST /api/guest/voice?case=S02

(audio/wav, 215084 bytes)
```

Answer 200:

```json
{
  "guest": "Daniel Okafor",
  "via": "voice",
  "text": "The door does not open",
  "replies": [
    "Hi Daniel, thank you for your message. I have asked Sophie Wendt and am waiting for their answer. I will write again as soon as something changes."
  ],
  "cases": [
    {
      "id": "C15",
      "title": "Door lock of Lindenhof Studio 11 is at 9% battery",
      "urgency": "high",
      "status": "open"
    }
  ],
  "board": {
    "now": "2026-11-28T09:02:00.000Z",
    "clock": "2026-11-28 10:02",
    "counts": {
      "open": 18,
      "done": 2,
      "proactive": 7,
      "needsPerson": 9,
      "actions": 48
    },
    "cases": [
      {
        "id": "C06",
        "situation": "S04",
        "title": "No heating or hot water in the building",
        "quote": "Good morning, there is no hot water, the shower is ice cold.",
        "unit": "Lindenhof Balcony 21",
        "unitId": "unt-6afae923ccc8",
        "place": "Lindenhof, Berlin",
        "guest": "Sarah Whitfield",
        "category": "building",
        "urgency": "urgent",
        "status": "open",
        "verdict": "4 things still open before this is fixed.",
        "proactive": false,
        "overdue": false,
        "waitedMinutes": null,
        "language": "en",
        "flags": [
          "waiting",
          "promise"
        ],
        "parent": null,
        "links": [],
        "conflict": null,
        "needsPerson": [],
        "explainedBy": "WG: Wartungsarbeiten Heizung Vorderhaus",
        "steps": [
          {
            "id": "first",
            "text": "First message to the guest within 5 minutes",
            "team": "Settled",
            "kind": "reply",
            "state": "done",
            "note": "Hi Sarah, I am sorry, and I should have told you before: the building is working on its central heating today, planned from 08:00 to about 16:00. During that time there is no heating and no hot water in your part of the house. It is not you…",
            "source": null,
            "at": 1795856400000
          },
          {
            "id": "who",
            "text": "Everyone in the building who is affected",
            "team": "Settled",
            "kind": "check",
            "state": "done",
            "note": "In this building now: Sarah Whitfield in Lindenhof Balcony 21. Arriving within two days: Daniel Okafor arrives in Lindenhof Studio 11 2026-11-28. They need to know before they arrive.",
            "source": null,
            "at": 1795856400000
          },
          "… 4 more"
        ],
        "facts": [
          {
            "text": "An unread mail explains this: \"WG: Wartungsarbeiten Heizung Vorderhaus\" from Lindenhof Grundbesitz GmbH (S. Weiß), received 2026-11-27 18:47. Planned 2026-11-28 08:00 to 16:00. Nobody told the guests.",
            "source": "emails"
          },
          {
            "text": "In this building now: Sarah Whitfield in Lindenhof Balcony 21. Arriving within two days: Daniel Okafor arrives in Lindenhof Studio 11 2026-11-28. They need to know before they arrive.",
            "source": "data"
          }
        ],
        "evidence": [
          {
            "about": "main",
            "n": 5,
            "at": 1795850100000,
            "who": "Guest",
            "text": "Good morning, there is no hot water, the shower is ice cold.",
            "score": 0.96
          },
          {
            "about": "promise",
            "n": 9,
            "at": 1795853640000,
            "who": "Lena Hartmann",
            "text": "Hi Sarah, sorry about this! We are checking what is going on and will come back to you.",
            "score": 0.72
          },
          "… 1 more"
        ],
        "timeline": [
          {
            "at": 1795856400000,
            "kind": "opened",
            "by": "system",
            "text": "Opened from the guest's messages"
          },
          {
            "at": 1795856400000,
            "kind": "message",
            "by": "Settled",
            "text": "Hi Sarah, I am sorry, and I should have told you before: the building is working on its central heating today, planned from 08:00 to about 16:00. During that time there is no heating and no hot water in your part of the house. It is not you…"
          }
        ]
      },
      {
        "id": "C08",
        "situation": "S03",
        "title": "Mould in the flat",
        "quote": "Hello, we noticed black mould in the bathroom, in the corner of the ceiling and behind the washing machine (photos attached). Our daughter has asthma and she coughed a lot this night. We are worried. Is it possible to move to another apartm…",
        "unit": "Lindenhof Garden Flat 02",
        "unitId": "unt-f781c5368a2e",
        "place": "Lindenhof, Berlin",
        "guest": "Camille Moreau",
        "category": "health",
        "urgency": "urgent",
        "status": "open",
        "verdict": "4 things still open before this is fixed.",
        "proactive": false,
        "overdue": false,
        "waitedMinutes": null,
        "language": "en",
        "flags": [
          "risk",
          "waiting",
          "… 1 more"
        ],
        "parent": null,
        "links": [],
        "conflict": null,
        "needsPerson": [
          {
            "step": "approve",
            "text": "Move, hotel or refund approved",
            "team": "Guest Experience",
            "recommend": "No flat is free. Approve a hotel for the remaining nights or a full refund of them."
          }
        ],
        "explainedBy": null,
        "steps": [
          {
            "id": "first",
            "text": "Guest told they do not have to stay in that room",
            "team": "Settled",
            "kind": "reply",
            "state": "done",
            "note": "Hi Camille, thank you for the photos. I am very sorry. Please do not feel you have to stay in that room. I am checking right now where you can sleep tonight and will write within 30 minutes.",
            "source": null,
            "at": 1795856400000
          },
          {
            "id": "hold",
            "text": "Replacement flat found and held",
            "team": "Settled",
            "kind": "hold",
            "state": "done",
            "note": "No flat of ours is free for those nights.",
            "source": null,
            "at": 1795856400000
          },
          "… 5 more"
        ],
        "facts": [
          {
            "text": "No replacement flat is free for those nights.",
            "source": "data"
          }
        ],
        "evidence": [
          {
            "about": "main",
            "n": 4,
            "at": 1795854600000,
            "who": "Guest",
            "text": "Hello, we noticed black mould in the bathroom, in the corner of the ceiling and behind the washing machine (photos attached). Our daughter has asthma and she coughed a lot this night. We are worried. Is it possible to move to another apartm…",
            "score": 0.97
          },
          {
            "about": "risk",
            "n": 4,
            "at": 1795854600000,
            "who": "Guest",
            "text": "Hello, we noticed black mould in the bathroom, in the corner of the ceiling and behind the washing machine (photos attached). Our daughter has asthma and she coughed a lot this night. We are worried. Is it possible to move to another apartm…",
            "score": 0.98
          }
        ],
        "timeline": [
          {
            "at": 1795856400000,
            "kind": "opened",
            "by": "system",
            "text": "Opened from the guest's messages"
          },
          {
            "at": 1795856400000,
            "kind": "message",
            "by": "Settled",
            "text": "Hi Camille, thank you for the photos. I am very sorry. Please do not feel you have to stay in that room. I am checking right now where you can sleep tonight and will write within 30 minutes."
          }
        ]
      },
      "… 18 more"
    ]
  },
  "heard": true
}
```

### WhatsApp, inbound

The webhook of the Vonage Messages API. It must be signed by Vonage or carry the shared secret. The sender is found by the phone number of the booking. The answer goes back by WhatsApp.

```
POST /webhooks/whatsapp?secret=example-webhook-secret

{"from":"447700900182","message_type":"text","text":"Any update? We would like to shower before going out."}
```

Answer 200:

```json
{
  "ok": true,
  "taken": true,
  "guest": "Sarah Whitfield",
  "via": "WhatsApp",
  "text": "Any update? We would like to shower before going out.",
  "replies": [
    "Hi Sarah, thank you for your message. I have asked building management and am waiting for their answer. I will write again as soon as something changes."
  ],
  "sent": {
    "sent": true,
    "id": "example-message"
  }
}
```

## The on-site guide

For the person standing in the flat. A case is addressed by its id or by its situation (`S01`).

### The guide of a case

The plan of the flat, its pins, the tasks, the next task and what to say now. `say` is in the guest's language when the guest is the one being guided.

```
GET /api/cases/S01/guide
```

Answer 200:

```json
{
  "case": "C09",
  "unit": "Lindenhof Loft 31",
  "schematic": true,
  "outline": {
    "width": 9.17,
    "depth": 6.32,
    "rooms": [
      {
        "id": "living-room-with-kitchen",
        "name": "Living room with kitchen",
        "size": "17 m²",
        "points": [
          [
            0,
            0
          ],
          [
            6.88,
            0
          ],
          "… 2 more"
        ],
        "at": [
          3.44,
          1.26
        ]
      },
      {
        "id": "bathroom",
        "name": "Bathroom",
        "size": "6 m²",
        "points": [
          [
            6.88,
            0
          ],
          [
            9.17,
            0
          ],
          "… 2 more"
        ],
        "at": [
          8.02,
          1.26
        ]
      },
      "… 3 more"
    ]
  },
  "pins": [
    {
      "id": "ame-b722c11218ef",
      "name": "Smoke detector",
      "where": "Hallway and gallery",
      "room": "hallway",
      "roomName": "Hallway",
      "x": 1.08,
      "y": 5.97,
      "kind": "equipment",
      "status": "operational",
      "how": null,
      "note": null
    },
    {
      "id": "ame-e332928d871e",
      "name": "Electric heater",
      "where": "Cupboard in the hallway",
      "room": "hallway",
      "roomName": "Hallway",
      "x": 2.16,
      "y": 5.97,
      "kind": "equipment",
      "status": "operational",
      "how": null,
      "note": "1 piece, bought 11/2026"
    },
    "… 3 more"
  ],
  "wayIn": [
    {
      "name": "Apartment door",
      "how": "Apartment 31. Type your code on the small keypad next to the door and press the check mark. The lock turns by itself.",
      "backup": false
    },
    {
      "name": "Backup key",
      "how": "Only if the keypad does not work: a key box is in the bike room of the courtyard (left side). Ask us for the code.",
      "backup": true
    }
  ],
  "tasks": [
    {
      "id": "boiler",
      "who": "guest",
      "pin": "boiler",
      "pinName": "Gas boiler",
      "room": "Bathroom",
      "x": 7.8,
      "y": 1.82,
      "say": "Go to the bathroom. On the boiler: Display shows F. and a number. F.28 no ignition. Press the reset button (flame symbol) for about 3 seconds. Wait 2 minutes. If it starts again, ok. If F.28 comes back within the hour: technician.",
      "photo": {
        "ask": "A photo of the boiler display after the reset",
        "shows": "the display or front of a gas boiler",
        "read": "the error code or temperature on the display"
      },
      "done": false,
      "check": null
    },
    {
      "id": "heater",
      "who": "guest",
      "pin": "ame-e332928d871e",
      "pinName": "Electric heater",
      "room": "Hallway",
      "x": 2.16,
      "y": 5.97,
      "say": "There is an electric heater in the cupboard in the hallway. Put it in the coldest room first.",
      "photo": null,
      "done": false,
      "check": null
    }
  ],
  "next": {
    "id": "boiler",
    "who": "guest",
    "pin": "boiler",
    "pinName": "Gas boiler",
    "room": "Bathroom",
    "x": 7.8,
    "y": 1.82,
    "say": "Go to the bathroom. On the boiler: Display shows F. and a number. F.28 no ignition. Press the reset button (flame symbol) for about 3 seconds. Wait 2 minutes. If it starts again, ok. If F.28 comes back within the hour: technician.",
    "photo": {
      "ask": "A photo of the boiler display after the reset",
      "shows": "the display or front of a gas boiler",
      "read": "the error code or temperature on the display"
    },
    "done": false,
    "check": null
  },
  "plan": "schematic",
  "unitId": "unt-a80ad179fd0b",
  "title": "No heating and no hot water",
  "guest": "Anna Zielińska",
  "language": "en",
  "position": null,
  "say": "Go to the bathroom. On the boiler: Display shows F. and a number. F.28 no ignition. Press the reset button (flame symbol) for about 3 seconds. Wait 2 minutes. If it starts again, ok. If F.28 comes back within the hour: technician.",
  "sayLanguage": "en"
}
```

### Where the person is

From a tap (`x`, `y` in metres), a room (`room`), a pin (`pin`) or a sentence (`said`).

```
POST /api/cases/S01/position

{"said":"I am standing in the hallway now"}
```

Answer 200:

```json
{
  "case": "C09",
  "unit": "Lindenhof Loft 31",
  "schematic": true,
  "outline": {
    "width": 9.17,
    "depth": 6.32,
    "rooms": [
      {
        "id": "living-room-with-kitchen",
        "name": "Living room with kitchen",
        "size": "17 m²",
        "points": [
          [
            0,
            0
          ],
          [
            6.88,
            0
          ],
          "… 2 more"
        ],
        "at": [
          3.44,
          1.26
        ]
      },
      {
        "id": "bathroom",
        "name": "Bathroom",
        "size": "6 m²",
        "points": [
          [
            6.88,
            0
          ],
          [
            9.17,
            0
          ],
          "… 2 more"
        ],
        "at": [
          8.02,
          1.26
        ]
      },
      "… 3 more"
    ]
  },
  "pins": [
    {
      "id": "ame-b722c11218ef",
      "name": "Smoke detector",
      "where": "Hallway and gallery",
      "room": "hallway",
      "roomName": "Hallway",
      "x": 1.08,
      "y": 5.97,
      "kind": "equipment",
      "status": "operational",
      "how": null,
      "note": null
    },
    {
      "id": "ame-e332928d871e",
      "name": "Electric heater",
      "where": "Cupboard in the hallway",
      "room": "hallway",
      "roomName": "Hallway",
      "x": 2.16,
      "y": 5.97,
      "kind": "equipment",
      "status": "operational",
      "how": null,
      "note": "1 piece, bought 11/2026"
    },
    "… 3 more"
  ],
  "wayIn": [
    {
      "name": "Apartment door",
      "how": "Apartment 31. Type your code on the small keypad next to the door and press the check mark. The lock turns by itself.",
      "backup": false
    },
    {
      "name": "Backup key",
      "how": "Only if the keypad does not work: a key box is in the bike room of the courtyard (left side). Ask us for the code.",
      "backup": true
    }
  ],
  "tasks": [
    {
      "id": "boiler",
      "who": "guest",
      "pin": "boiler",
      "pinName": "Gas boiler",
      "room": "Bathroom",
      "x": 7.8,
      "y": 1.82,
      "say": "Go to the bathroom. On the boiler: Display shows F. and a number. F.28 no ignition. Press the reset button (flame symbol) for about 3 seconds. Wait 2 minutes. If it starts again, ok. If F.28 comes back within the hour: technician.",
      "photo": {
        "ask": "A photo of the boiler display after the reset",
        "shows": "the display or front of a gas boiler",
        "read": "the error code or temperature on the display"
      },
      "done": false,
      "check": null
    },
    {
      "id": "heater",
      "who": "guest",
      "pin": "ame-e332928d871e",
      "pinName": "Electric heater",
      "room": "Hallway",
      "x": 2.16,
      "y": 5.97,
      "say": "There is an electric heater in the cupboard in the hallway. Put it in the coldest room first.",
      "photo": null,
      "done": false,
      "check": null
    }
  ],
  "next": {
    "id": "boiler",
    "who": "guest",
    "pin": "boiler",
    "pinName": "Gas boiler",
    "room": "Bathroom",
    "x": 7.8,
    "y": 1.82,
    "say": "Go to the bathroom. On the boiler: Display shows F. and a number. F.28 no ignition. Press the reset button (flame symbol) for about 3 seconds. Wait 2 minutes. If it starts again, ok. If F.28 comes back within the hour: technician.",
    "photo": {
      "ask": "A photo of the boiler display after the reset",
      "shows": "the display or front of a gas boiler",
      "read": "the error code or temperature on the display"
    },
    "done": false,
    "check": null
  },
  "plan": "schematic",
  "unitId": "unt-a80ad179fd0b",
  "title": "No heating and no hot water",
  "guest": "Anna Zielińska",
  "language": "en",
  "position": {
    "x": 4.59,
    "y": 5.69,
    "room": "hallway",
    "roomName": "Hallway",
    "near": [],
    "heading_deg": null,
    "source": "said",
    "reason": "heard: \"I am standing in the hallway now\"",
    "at": "2026-11-29T07:06:15.263Z"
  },
  "say": "You are in the hallway. Go to the bathroom.",
  "sayLanguage": "en",
  "heard": {
    "room": "hallway",
    "p": 1
  }
}
```

### One look of the live camera

A JPEG frame. The answer says which room it is, which landmarks are in view and whether the dot moved. Every look is appended to `out/see.jsonl`.

```
POST /api/cases/S01/see?heading=90

(image/jpeg, 66261 bytes)
```

Answer 200:

```json
{
  "case": "C09",
  "unit": "Lindenhof Loft 31",
  "schematic": true,
  "outline": {
    "width": 9.17,
    "depth": 6.32,
    "rooms": [
      {
        "id": "living-room-with-kitchen",
        "name": "Living room with kitchen",
        "size": "17 m²",
        "points": [
          [
            0,
            0
          ],
          [
            6.88,
            0
          ],
          "… 2 more"
        ],
        "at": [
          3.44,
          1.26
        ]
      },
      {
        "id": "bathroom",
        "name": "Bathroom",
        "size": "6 m²",
        "points": [
          [
            6.88,
            0
          ],
          [
            9.17,
            0
          ],
          "… 2 more"
        ],
        "at": [
          8.02,
          1.26
        ]
      },
      "… 3 more"
    ]
  },
  "pins": [
    {
      "id": "ame-b722c11218ef",
      "name": "Smoke detector",
      "where": "Hallway and gallery",
      "room": "hallway",
      "roomName": "Hallway",
      "x": 1.08,
      "y": 5.97,
      "kind": "equipment",
      "status": "operational",
      "how": null,
      "note": null
    },
    {
      "id": "ame-e332928d871e",
      "name": "Electric heater",
      "where": "Cupboard in the hallway",
      "room": "hallway",
      "roomName": "Hallway",
      "x": 2.16,
      "y": 5.97,
      "kind": "equipment",
      "status": "operational",
      "how": null,
      "note": "1 piece, bought 11/2026"
    },
    "… 3 more"
  ],
  "wayIn": [
    {
      "name": "Apartment door",
      "how": "Apartment 31. Type your code on the small keypad next to the door and press the check mark. The lock turns by itself.",
      "backup": false
    },
    {
      "name": "Backup key",
      "how": "Only if the keypad does not work: a key box is in the bike room of the courtyard (left side). Ask us for the code.",
      "backup": true
    }
  ],
  "tasks": [
    {
      "id": "boiler",
      "who": "guest",
      "pin": "boiler",
      "pinName": "Gas boiler",
      "room": "Bathroom",
      "x": 7.8,
      "y": 1.82,
      "say": "Go to the bathroom. On the boiler: Display shows F. and a number. F.28 no ignition. Press the reset button (flame symbol) for about 3 seconds. Wait 2 minutes. If it starts again, ok. If F.28 comes back within the hour: technician.",
      "photo": {
        "ask": "A photo of the boiler display after the reset",
        "shows": "the display or front of a gas boiler",
        "read": "the error code or temperature on the display"
      },
      "done": false,
      "check": null
    },
    {
      "id": "heater",
      "who": "guest",
      "pin": "ame-e332928d871e",
      "pinName": "Electric heater",
      "room": "Hallway",
      "x": 2.16,
      "y": 5.97,
      "say": "There is an electric heater in the cupboard in the hallway. Put it in the coldest room first.",
      "photo": null,
      "done": false,
      "check": null
    }
  ],
  "next": {
    "id": "boiler",
    "who": "guest",
    "pin": "boiler",
    "pinName": "Gas boiler",
    "room": "Bathroom",
    "x": 7.8,
    "y": 1.82,
    "say": "Go to the bathroom. On the boiler: Display shows F. and a number. F.28 no ignition. Press the reset button (flame symbol) for about 3 seconds. Wait 2 minutes. If it starts again, ok. If F.28 comes back within the hour: technician.",
    "photo": {
      "ask": "A photo of the boiler display after the reset",
      "shows": "the display or front of a gas boiler",
      "read": "the error code or temperature on the display"
    },
    "done": false,
    "check": null
  },
  "plan": "schematic",
  "unitId": "unt-a80ad179fd0b",
  "title": "No heating and no hot water",
  "guest": "Anna Zielińska",
  "language": "en",
  "position": {
    "x": 4.59,
    "y": 5.69,
    "room": "hallway",
    "roomName": "Hallway",
    "near": [],
    "heading_deg": null,
    "source": "said",
    "reason": "heard: \"I am standing in the hallway now\"",
    "at": "2026-11-29T07:06:15.263Z"
  },
  "say": "You are in the hallway. Go to the bathroom.",
  "sayLanguage": "en",
  "seen": {
    "room": null,
    "sure": 0.39,
    "visible": [],
    "match": null,
    "moved": false
  }
}
```

### Tag a spot

The frame becomes the reference photo of a named spot at the current position.

```
POST /api/cases/S01/tag?name=Fuse box

(image/jpeg, 66261 bytes)
```

Answer 201:

```json
{
  "case": "C09",
  "unit": "Lindenhof Loft 31",
  "schematic": true,
  "outline": {
    "width": 9.17,
    "depth": 6.32,
    "rooms": [
      {
        "id": "living-room-with-kitchen",
        "name": "Living room with kitchen",
        "size": "17 m²",
        "points": [
          [
            0,
            0
          ],
          [
            6.88,
            0
          ],
          "… 2 more"
        ],
        "at": [
          3.44,
          1.26
        ]
      },
      {
        "id": "bathroom",
        "name": "Bathroom",
        "size": "6 m²",
        "points": [
          [
            6.88,
            0
          ],
          [
            9.17,
            0
          ],
          "… 2 more"
        ],
        "at": [
          8.02,
          1.26
        ]
      },
      "… 3 more"
    ]
  },
  "pins": [
    {
      "id": "ame-b722c11218ef",
      "name": "Smoke detector",
      "where": "Hallway and gallery",
      "room": "hallway",
      "roomName": "Hallway",
      "x": 1.08,
      "y": 5.97,
      "kind": "equipment",
      "status": "operational",
      "how": null,
      "note": null
    },
    {
      "id": "ame-e332928d871e",
      "name": "Electric heater",
      "where": "Cupboard in the hallway",
      "room": "hallway",
      "roomName": "Hallway",
      "x": 2.16,
      "y": 5.97,
      "kind": "equipment",
      "status": "operational",
      "how": null,
      "note": "1 piece, bought 11/2026"
    },
    "… 4 more"
  ],
  "wayIn": [
    {
      "name": "Apartment door",
      "how": "Apartment 31. Type your code on the small keypad next to the door and press the check mark. The lock turns by itself.",
      "backup": false
    },
    {
      "name": "Backup key",
      "how": "Only if the keypad does not work: a key box is in the bike room of the courtyard (left side). Ask us for the code.",
      "backup": true
    }
  ],
  "tasks": [
    {
      "id": "boiler",
      "who": "guest",
      "pin": "boiler",
      "pinName": "Gas boiler",
      "room": "Bathroom",
      "x": 7.8,
      "y": 1.82,
      "say": "Go to the bathroom. On the boiler: Display shows F. and a number. F.28 no ignition. Press the reset button (flame symbol) for about 3 seconds. Wait 2 minutes. If it starts again, ok. If F.28 comes back within the hour: technician.",
      "photo": {
        "ask": "A photo of the boiler display after the reset",
        "shows": "the display or front of a gas boiler",
        "read": "the error code or temperature on the display"
      },
      "done": false,
      "check": null
    },
    {
      "id": "heater",
      "who": "guest",
      "pin": "ame-e332928d871e",
      "pinName": "Electric heater",
      "room": "Hallway",
      "x": 2.16,
      "y": 5.97,
      "say": "There is an electric heater in the cupboard in the hallway. Put it in the coldest room first.",
      "photo": null,
      "done": false,
      "check": null
    }
  ],
  "next": {
    "id": "boiler",
    "who": "guest",
    "pin": "boiler",
    "pinName": "Gas boiler",
    "room": "Bathroom",
    "x": 7.8,
    "y": 1.82,
    "say": "Go to the bathroom. On the boiler: Display shows F. and a number. F.28 no ignition. Press the reset button (flame symbol) for about 3 seconds. Wait 2 minutes. If it starts again, ok. If F.28 comes back within the hour: technician.",
    "photo": {
      "ask": "A photo of the boiler display after the reset",
      "shows": "the display or front of a gas boiler",
      "read": "the error code or temperature on the display"
    },
    "done": false,
    "check": null
  },
  "plan": "schematic",
  "unitId": "unt-a80ad179fd0b",
  "title": "No heating and no hot water",
  "guest": "Anna Zielińska",
  "language": "en",
  "position": {
    "x": 4.59,
    "y": 5.69,
    "room": "hallway",
    "roomName": "Hallway",
    "near": [],
    "heading_deg": null,
    "source": "said",
    "reason": "heard: \"I am standing in the hallway now\"",
    "at": "2026-11-29T07:06:15.263Z"
  },
  "say": "You are in the hallway. Go to the bathroom.",
  "sayLanguage": "en",
  "tagged": {
    "id": "tag-3300a46f",
    "name": "Fuse box",
    "room": "Hallway"
  }
}
```

### A proof photo

Checked before the task counts as done: usable, and showing the right thing.

```
POST /api/cases/S01/guide/boiler/photo

(image/jpeg, 66261 bytes)
```

Answer 200:

```json
{
  "case": "C09",
  "unit": "Lindenhof Loft 31",
  "schematic": true,
  "outline": {
    "width": 9.17,
    "depth": 6.32,
    "rooms": [
      {
        "id": "living-room-with-kitchen",
        "name": "Living room with kitchen",
        "size": "17 m²",
        "points": [
          [
            0,
            0
          ],
          [
            6.88,
            0
          ],
          "… 2 more"
        ],
        "at": [
          3.44,
          1.26
        ]
      },
      {
        "id": "bathroom",
        "name": "Bathroom",
        "size": "6 m²",
        "points": [
          [
            6.88,
            0
          ],
          [
            9.17,
            0
          ],
          "… 2 more"
        ],
        "at": [
          8.02,
          1.26
        ]
      },
      "… 3 more"
    ]
  },
  "pins": [
    {
      "id": "ame-b722c11218ef",
      "name": "Smoke detector",
      "where": "Hallway and gallery",
      "room": "hallway",
      "roomName": "Hallway",
      "x": 1.08,
      "y": 5.97,
      "kind": "equipment",
      "status": "operational",
      "how": null,
      "note": null
    },
    {
      "id": "ame-e332928d871e",
      "name": "Electric heater",
      "where": "Cupboard in the hallway",
      "room": "hallway",
      "roomName": "Hallway",
      "x": 2.16,
      "y": 5.97,
      "kind": "equipment",
      "status": "operational",
      "how": null,
      "note": "1 piece, bought 11/2026"
    },
    "… 4 more"
  ],
  "wayIn": [
    {
      "name": "Apartment door",
      "how": "Apartment 31. Type your code on the small keypad next to the door and press the check mark. The lock turns by itself.",
      "backup": false
    },
    {
      "name": "Backup key",
      "how": "Only if the keypad does not work: a key box is in the bike room of the courtyard (left side). Ask us for the code.",
      "backup": true
    }
  ],
  "tasks": [
    {
      "id": "boiler",
      "who": "guest",
      "pin": "boiler",
      "pinName": "Gas boiler",
      "room": "Bathroom",
      "x": 7.8,
      "y": 1.82,
      "say": "Go to the bathroom. On the boiler: Display shows F. and a number. F.28 no ignition. Press the reset button (flame symbol) for about 3 seconds. Wait 2 minutes. If it starts again, ok. If F.28 comes back within the hour: technician.",
      "photo": {
        "ask": "A photo of the boiler display after the reset",
        "shows": "the display or front of a gas boiler",
        "read": "the error code or temperature on the display"
      },
      "done": false,
      "check": {
        "done": false,
        "problems": [
          "does not show the display or front of a gas boiler"
        ],
        "score": 0.08,
        "at": "2026-11-29T07:06:15.366Z"
      }
    },
    {
      "id": "heater",
      "who": "guest",
      "pin": "ame-e332928d871e",
      "pinName": "Electric heater",
      "room": "Hallway",
      "x": 2.16,
      "y": 5.97,
      "say": "There is an electric heater in the cupboard in the hallway. Put it in the coldest room first.",
      "photo": null,
      "done": false,
      "check": null
    }
  ],
  "next": {
    "id": "boiler",
    "who": "guest",
    "pin": "boiler",
    "pinName": "Gas boiler",
    "room": "Bathroom",
    "x": 7.8,
    "y": 1.82,
    "say": "Go to the bathroom. On the boiler: Display shows F. and a number. F.28 no ignition. Press the reset button (flame symbol) for about 3 seconds. Wait 2 minutes. If it starts again, ok. If F.28 comes back within the hour: technician.",
    "photo": {
      "ask": "A photo of the boiler display after the reset",
      "shows": "the display or front of a gas boiler",
      "read": "the error code or temperature on the display"
    },
    "done": false,
    "check": {
      "done": false,
      "problems": [
        "does not show the display or front of a gas boiler"
      ],
      "score": 0.08,
      "at": "2026-11-29T07:06:15.366Z"
    }
  },
  "plan": "schematic",
  "unitId": "unt-a80ad179fd0b",
  "title": "No heating and no hot water",
  "guest": "Anna Zielińska",
  "language": "en",
  "position": {
    "x": 7.8,
    "y": 1.82,
    "room": "bathroom",
    "roomName": "Bathroom",
    "near": [],
    "heading_deg": null,
    "source": "photo",
    "reason": "photo: Gas boiler",
    "at": "2026-11-29T07:06:15.366Z"
  },
  "say": "Go to the bathroom. On the boiler: Display shows F. and a number. F.28 no ignition. Press the reset button (flame symbol) for about 3 seconds. Wait 2 minutes. If it starts again, ok. If F.28 comes back within the hour: technician.",
  "sayLanguage": "en",
  "result": {
    "done": false,
    "problems": [
      "does not show the display or front of a gas boiler"
    ],
    "score": 0.08
  }
}
```

### The instruction as speech

Audio of `say`, spoken by Gradium. The page falls back to the browser's voice when this is not there.

```
GET /api/cases/S01/speak
```

Answer 200:

```
audio/wav, 1758764 bytes
```

### The position, live

Server-sent events with the position and the instruction, for every page that has the case open.

```
GET /api/cases/S01/position/events
```

Answer 200:

```
data: {"position":{"x":7.8,"y":1.82,"room":"bathroom","roomName":"Bathroom","near":[],"heading_deg":null,"source":"photo","reason":"photo: Gas boiler","at":"2026-11-29T07:06:15.366Z"},"say":"Go to the bathroom. On the boiler: Display shows F. and a number. F.28 no ignition. Press the reset button (flame symbol) for about 3 seconds. Wait 2 minutes. If it starts again, ok. If F.28 comes back within the hour: technician.","sayLanguage":"en"}

…
```

### The flat in 3D

A page for a frame. The host page sends it pins and the live position with `postMessage`.

```
GET /api/cases/S01/twin
```

Answer 200:

```
text/html; charset=utf-8, 72968 bytes
```

## Plans of flats

A flat without a plan is drawn from its room list and area. A scan or a plan photo replaces that drawing; pins are then placed by room name.

### The plan of a flat



```
GET /api/units/unt-467bd4d4d64f/plan
```

Answer 200:

```json
{
  "has": false,
  "unit": "Kanalblick Work and Stay",
  "source": "schematic"
}
```

### A 3D scan

OBJ or PLY from a scanner app. `rooms` names the rooms that were found, largest first.

```
POST /api/units/unt-467bd4d4d64f/scan?rooms=Living room,Bedroom,Kitchen,Hallway,Bathroom

(application/octet-stream, 7512 bytes)
```

Answer 201:

```json
{
  "has": true,
  "unit": "Kanalblick Work and Stay",
  "source": "scan",
  "info": {
    "kind": "obj",
    "points": 192,
    "triangles": 288,
    "up": "y",
    "width": 10.75,
    "depth": 7.45,
    "height": 2.63,
    "cell": 0.05,
    "rooms": 5
  },
  "rooms": [
    {
      "id": "room-1",
      "name": "Living room",
      "size": "14.8 m2"
    },
    {
      "id": "room-2",
      "name": "Bedroom",
      "size": "12.2 m2"
    },
    "… 3 more"
  ],
  "outline": {
    "width": 10.75,
    "depth": 7.45,
    "rooms": [
      {
        "id": "room-1",
        "name": "Living room",
        "size": "14.8 m2",
        "points": [
          [
            4.5,
            0.5
          ],
          [
            10.2,
            0.5
          ],
          "… 2 more"
        ],
        "at": [
          7.35,
          1.8
        ]
      },
      {
        "id": "room-2",
        "name": "Bedroom",
        "size": "12.2 m2",
        "points": [
          [
            0.5,
            0.5
          ],
          [
            4.2,
            0.5
          ],
          "… 2 more"
        ],
        "at": [
          2.35,
          2.15
        ]
      },
      "… 3 more"
    ]
  }
}
```

### Name a room



```
POST /api/units/unt-467bd4d4d64f/plan/room

{"id":"room-4","name":"Bathroom"}
```

Answer 200:

```json
{
  "has": true,
  "unit": "Kanalblick Work and Stay",
  "source": "scan",
  "info": {
    "kind": "obj",
    "points": 192,
    "triangles": 288,
    "up": "y",
    "width": 10.75,
    "depth": 7.45,
    "height": 2.63,
    "cell": 0.05,
    "rooms": 5
  },
  "rooms": [
    {
      "id": "room-1",
      "name": "Living room",
      "size": "14.8 m2"
    },
    {
      "id": "room-2",
      "name": "Bedroom",
      "size": "12.2 m2"
    },
    "… 3 more"
  ],
  "outline": {
    "width": 10.75,
    "depth": 7.45,
    "rooms": [
      {
        "id": "room-1",
        "name": "Living room",
        "size": "14.8 m2",
        "points": [
          [
            4.5,
            0.5
          ],
          [
            10.2,
            0.5
          ],
          "… 2 more"
        ],
        "at": [
          7.35,
          1.8
        ]
      },
      {
        "id": "room-2",
        "name": "Bedroom",
        "size": "12.2 m2",
        "points": [
          [
            0.5,
            0.5
          ],
          [
            4.2,
            0.5
          ],
          "… 2 more"
        ],
        "at": [
          2.35,
          2.15
        ]
      },
      "… 3 more"
    ]
  }
}
```

### Back to the drawn plan



```
DELETE /api/units/unt-467bd4d4d64f/plan
```

Answer 200:

```json
{
  "has": false,
  "unit": "Kanalblick Work and Stay",
  "source": "schematic"
}
```

### A plan photo

`POST /api/units/<unit>/plan?width=<metres>&rooms=<names>` takes a flat picture of a floor plan (JPEG, PNG or WebP). It is traced by the vector model and the rooms are found on the lines. It answers like the scan route, or 503 when the vector model is not set up.
