# Native apps: LiDAR scan and live position

The web app runs on any phone. Two things need a native app to be good: scanning a flat in 3D, and knowing
where the phone is in that flat to within a step, all the time. This is the plan for an iPhone app and an
Android app, and the server routes they use. All routes exist today unless marked **(to build)**.

## Who uses what

| | iPhone (LiDAR: iPhone 12 Pro and later Pro models) | Android (ARCore) | Any phone (web) |
|---|---|---|---|
| Owner: scan the flat | RoomPlan: walls, doors, windows, room types, in metres | ARCore depth, or a scanner app's OBJ/PLY export | upload a scan file, or keep the plan drawn from the room list |
| Owner: tag spots | point and tap; the spot keeps its exact position in the scan | same, with ARCore anchors | camera tag: a reference photo, recognised by the model |
| Renter: live position | ARKit world tracking, relocalised on the owner's saved world map | ARCore tracking from a camera fix | a camera look about once a second, steps and compass in between |
| Voice guide | the same spoken instructions | same | same |

## 1. The owner scans the flat

iPhone: RoomPlan (`RoomCaptureSession`) while the owner walks the flat. When it is done:

1. Export the walls as OBJ (`CapturedRoom.export` to USDZ, then Model I/O `MDLAsset` to `.obj`) and send it:
   `POST /api/units/<unit>/scan?rooms=Living room,Bedroom,Kitchen,Bathroom,Hallway` with the OBJ as the body.
   The server finds the rooms, names them largest first, and the 3D view builds walls, doors and furniture
   from them (`twin/walls.mjs`). The 2D map, the pins and the guide switch to the scan by themselves.
2. Save the ARKit world map (`ARSession.getCurrentWorldMap`) and upload it with the unit, so renters'
   phones can relocalise in the same coordinates. `PUT /api/units/<unit>/worldmap` with the archived map as the body (up to 60 MB);
   the renter's phone gets it back with `GET /api/units/<unit>/worldmap`.
3. Better than OBJ, later: send RoomPlan's own result (walls with their size and position, doors, room types)
   so rooms are named without guessing. **(to build:** `POST /api/units/<unit>/roomplan`.)

Android: there is no RoomPlan. Use ARCore's depth to collect a point cloud and send it as PLY to the same
`/scan` route, or let the owner use any scanner app that exports OBJ or PLY.

The plan's x runs left to right and y from the back of the flat to the front, in metres. The scan's floor
plane becomes that plane; the native app keeps the transform from its AR world to plan metres.

## 2. The owner tags spots

Standing at the fuse box, the owner names the spot. The app knows where the phone is in plan metres, so the
spot is saved with its exact position:

    POST /api/units/<unit>/home/spots   {"name": "Main switch", "where": "Hallway", "note": "Flip the switch that is down back up.", "x": 2.4, "y": 6.1}

Contacts for tickets: `POST /api/units/<unit>/home/contacts {"role": "plumber", "name": "…", "phone": "+49…", "whatsapp": true}`.
`GET /api/units/<unit>/home` returns the kit, the rooms and the placed spots.

## 3. The renter is guided

1. The renter picks a spot, or asks for it: `POST /api/units/<unit>/find {"spot": "<id>", "reservation": "<id>"}`
   returns a guide case id (`F01`). A problem case works the same way with its own id.
2. iPhone: load the owner's world map and relocalise. From then on, two to four times a second, send the
   pose turned into plan metres:

       POST /api/cases/<id>/position   {"x": 3.1, "y": 5.4, "heading_deg": 270, "source": "xr"}

   The answer contains `say`, the next instruction ("You are in the hallway. Go to the bathroom."). Speak it
   when it changes, or play `GET /api/cases/<id>/speak` (audio in the guest's language).
3. Without a world map (Android, or a flat scanned on another device): get a first fix from the camera,
   `POST /api/cases/<id>/see` with a JPEG frame, then follow the phone with ARCore/ARKit tracking from that
   fix. The web page does the same with `xrToPlan` in `public/pose.js`, which ties AR space to the plan from
   one known position and heading.
4. `GET /api/cases/<id>/position/events` streams every position and instruction, for the 3D model on the
   team desk and for a second screen.
5. Proof photo: `POST /api/cases/<id>/guide/<task>/photo` with the picture.

## 4. What stays the same

Cases, tickets, replies in the guest's language, the owner's answers and the team desk do not change. The
native apps are two more ways in: a better scan, and a better position. Everything they send already has a
route, apart from the two marked **(to build)**.

## Building them

- iPhone: Swift, ARKit and RoomPlan (iOS 16 and later; RoomPlan needs a LiDAR iPhone or iPad). Xcode on a
  Mac to build and sign; TestFlight to hand it out.
- Android: Kotlin with ARCore (Depth API where the phone has it). Android Studio; an internal test track on
  Google Play.
- Both talk to the same server over https. Until they exist, the web app can be added to the home screen
  (Share → Add to Home Screen on iPhone, Install app on Android Chrome) and opens full screen.

## 5. Showing the web pages inside the native app

The iPhone app does not have to rebuild the screens. It can show the same pages in a `WKWebView` and add what
only native code has. `public/native.js` is the door between the two:

- Native to page: `window.Settled.pose({x, y, heading_deg})` in plan metres, as often as ARKit has a pose.
  The guide then takes its position from that and stops looking through the camera and counting steps.
  `window.Settled.scanned({unit})` after a scan upload.
- Page to native: a script message handler named `settled` receives
  `{type: "guide", case, unit, target: {name, room, x, y}, say, route}` whenever the next step changes, so the
  app can draw an arrow in AR to the target and speak `say`. `route` is the walking line from where the person
  is to the target: `[[x, y], …]` in plan metres, through the doorways, or `null` while the position is unknown.
  Draw it on the floor plane with the same transform the app uses for `pose`. The same route is in every
  message of `GET /api/cases/<id>/position/events` (`{position, route, say}`), so a second screen can follow
  the line live without asking again.
- Android: a `JavascriptInterface` named `SettledAndroid` with `post(String)` receives the same messages as JSON.

Pages need the camera and microphone permission of the web view (`WKUIDelegate` media capture) for the voice
button and the web camera fallback.

## 6. Codes and notifications

- Door instructions are only returned by `GET /api/me/guest` with a pass in the `x-settled-pass` header. The
  pass comes from `POST /api/verify/start {guest}` then `POST /api/verify/check {id, code}` (Vonage Verify).
  A native app can keep the pass in the Keychain.
- Tickets go to the contacts the owner added: WhatsApp when the contact is marked for it, a text message
  otherwise (Vonage Messages and SMS).
