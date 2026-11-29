// The on-site guide on a phone: where to go in the flat, what to do there, the photo that proves it.
// Works in any phone browser. Where you are comes from a tap on the plan, the room you name (typed or
// spoken), the photo you take, and, if you allow it, your steps and the compass in between.
import { $, el, api } from "./dom.js";
import { mountMap } from "./map.js";
import { advance, createStepDetector, compassOf } from "./pose.js";

const id = new URLSearchParams(location.search).get("case") || "";
const path = `/api/cases/${encodeURIComponent(id)}`;
let guide = null, map = null, position = null, heading = null, following = false;

function show(g) {
  guide = g; position = g.position || position;
  $("flat").textContent = g.unit; $("what").textContent = g.title;
  $("now").textContent = g.say;
  const t = g.next;
  $("why").textContent = t ? `${t.who === "guest" ? "For the guest" : t.who === "cleaner" ? "For the cleaner" : "For the person on site"} · ${t.pinName}, ${t.room}${position?.reason ? ` · you: ${position.reason}` : ""}` : "";
  $("photoLabel").hidden = !t?.photo;
  if (t?.photo) $("photoLabel").firstChild.textContent = t.photo.ask;
  if (!map) {
    map = mountMap($("map"), g.outline, { onTap: (p) => move({ ...p, heading_deg: heading, source: "tap" }), height: 340 });
    $("rooms").replaceChildren(...g.outline.rooms.map((r) => el("button", { class: "chip", type: "button", "data-room": r.id, text: r.name, onclick: () => move({ room: r.id, source: "room" }) })));
    $("planNote").textContent = g.schematic ? "This plan is drawn from the flat's room list and area. It shows the right rooms, not exact walls." : "";
  }
  map.setPins(g.pins.map((p) => ({ x: p.x, y: p.y, kind: t && p.id === t.pin ? "open" : g.tasks.some((k) => k.pin === p.id && k.done) ? "done" : "hazard" })).concat(g.tasks.filter((k) => !g.pins.some((p) => p.id === k.pin)).map((k) => ({ x: k.x, y: k.y, kind: k.done ? "done" : k === t ? "open" : "hazard" }))));
  map.setPosition(position);
  for (const chip of $("rooms").children) chip.dataset.on = position?.room === chip.dataset.room ? "1" : "";
  $("where").textContent = position?.roomName ? `You are in: ${position.roomName}.` : "Tap the plan where you are, or tell me the room.";
  $("tasks").replaceChildren(...(g.tasks.length ? g.tasks.map((k) => el("div", { class: "task", "data-state": k.done ? "done" : k === t ? "now" : "" }, el("span", { class: "dot" }),
    el("div", null, el("div", { class: "t", text: `${k.pinName} · ${k.room}` }), el("div", { class: "d", text: k.say }), k.check && !k.done ? el("div", { class: "d", text: `Photo not accepted: ${k.check.problems.join(", ")}.` }) : null))) : [el("p", { class: "note", text: "Nothing has to be done in the flat for this case." })]));
}
async function move(spot) { try { show(await api(`${path}/position`, { method: "POST", json: spot })); } catch (e) { $("where").textContent = e.message; } }

// read aloud: the browser's own voice, so it works offline and on every phone
function speak() {
  if (!("speechSynthesis" in window)) return;
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance($("now").textContent); u.lang = "en-GB"; u.rate = 0.98; speechSynthesis.speak(u);
}

// where you are, from what you say
$("sayForm").addEventListener("submit", async (e) => {
  e.preventDefault(); const text = $("said").value.trim(); if (!text) return;
  $("said").value = "";
  try { const g = await api(`${path}/position`, { method: "POST", json: { said: text } }); show(g); if (!g.heard) $("where").textContent = "I could not tell the room from that. Tap the plan or pick the room."; else speak(); } catch (err) { $("where").textContent = err.message; }
});
const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
$("talk").hidden = !Recognition;
$("talk").addEventListener("click", () => {
  const r = new Recognition(); r.lang = "en-GB"; r.interimResults = false; $("talk").dataset.on = "1";
  r.onresult = (ev) => { $("said").value = ev.results[0][0].transcript; $("sayForm").requestSubmit(); };
  r.onend = () => { $("talk").dataset.on = ""; }; r.onerror = () => { $("talk").dataset.on = ""; $("where").textContent = "I did not hear that. Type it instead."; };
  r.start();
});

// steps and compass between the fixes. iPhone asks for permission, and only from a tap.
$("follow").addEventListener("click", async () => {
  if (following) { following = false; $("follow").dataset.on = ""; $("follow").textContent = "Follow my steps"; return; }
  if (!position) { $("where").textContent = "First tap the plan where you are. Then I can follow your steps."; return; }
  try {
    for (const E of [window.DeviceMotionEvent, window.DeviceOrientationEvent]) if (E && typeof E.requestPermission === "function" && (await E.requestPermission()) !== "granted") throw new Error("Motion access was not allowed. Tap the plan instead.");
  } catch (e) { $("where").textContent = e.message; return; }
  following = true; $("follow").dataset.on = "1"; $("follow").textContent = "Following your steps";
});
const isStep = createStepDetector(); let lastSent = 0;
window.addEventListener("deviceorientationabsolute" in window ? "deviceorientationabsolute" : "deviceorientation", (e) => { const h = compassOf(e, screen.orientation?.angle || 0); if (h != null) heading = h; });
window.addEventListener("devicemotion", (e) => {
  if (!following || !position || heading == null) return;
  const a = e.accelerationIncludingGravity; if (!a || a.x == null) return;
  if (!isStep(Math.hypot(a.x, a.y, a.z), performance.now())) return;
  const next = advance(position, heading, 0.65);
  position = { ...position, ...next, heading_deg: heading }; map?.setPosition(position);
  if (performance.now() - lastSent > 700) { lastSent = performance.now(); move({ x: next.x, y: next.y, heading_deg: heading, source: "sensors" }); }
});

// the proof photo
$("photo").addEventListener("change", async () => {
  const file = $("photo").files[0], t = guide?.next; if (!file || !t) return;
  const box = $("result"); box.hidden = false; box.dataset.ok = ""; box.textContent = "Checking the photo…";
  try {
    const g = await api(`${path}/guide/${encodeURIComponent(t.id)}/photo`, { method: "POST", body: file, type: file.type || "image/jpeg" });
    box.dataset.ok = g.result.done ? "1" : "0"; box.textContent = g.result.done ? "Photo accepted. That step is done." : `Please take it again: ${g.result.problems.join(", ")}.`;
    show(g); if (g.result.done) speak();
  } catch (e) { box.dataset.ok = "0"; box.textContent = e.message; }
  $("photo").value = "";
});
$("speak").addEventListener("click", speak);

// ---- live camera: a frame every second or so says which room and which landmarks are in view ----
let stream = null, looking = false, lastSaid = "", lookTimer = 0;
const frame = (width = 512, quality = 0.6) => new Promise((done) => {
  const v = $("video"); if (!v.videoWidth) return done(null);
  const c = document.createElement("canvas"); c.width = width; c.height = Math.round(width * v.videoHeight / v.videoWidth);
  c.getContext("2d").drawImage(v, 0, 0, c.width, c.height); c.toBlob(done, "image/jpeg", quality);
});
async function look() {
  if (!stream) return;
  if (!looking && document.visibilityState === "visible") {
    looking = true;
    try {
      const blob = await frame();
      if (blob) {
        const g = await api(`${path}/see${heading != null ? `?heading=${Math.round(heading)}` : ""}`, { method: "POST", body: blob, type: "image/jpeg" });
        const s = g.seen;
        $("seen").textContent = s.match ? `This is the tagged spot: ${s.match.name}.` : s.visible.length ? `I see: ${s.visible.map((v) => v.name).join(", ")}.` : s.room ? `This looks like the ${g.outline.rooms.find((r) => r.id === s.room)?.name.toLowerCase()}.` : "I cannot tell yet. Point the camera into the room.";
        if (s.moved) position = g.position;
        show(g);
        if (g.say !== lastSaid) { lastSaid = g.say; speak(); }   // speaks only when the instruction changes
      }
    } catch (e) { $("seen").textContent = e.message; }
    looking = false;
  }
  lookTimer = setTimeout(look, 1200);
}
$("live").addEventListener("click", async () => {
  if (stream) { stream.getTracks().forEach((t) => t.stop()); stream = null; clearTimeout(lookTimer); $("video").hidden = true; $("tagForm").hidden = true; $("live").dataset.on = ""; $("live").textContent = "Live camera"; return; }
  if (!navigator.mediaDevices?.getUserMedia) { $("seen").textContent = "This browser gives no camera to web pages. Open the page over https."; return; }
  try {
    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 } }, audio: false });
    const v = $("video"); v.srcObject = stream; v.hidden = false; await v.play();
    $("tagForm").hidden = false; $("live").dataset.on = "1"; $("live").textContent = "Stop camera"; lastSaid = $("now").textContent;
    // the compass and steps help between two looks; iPhone only gives them after this tap
    try { for (const E of [window.DeviceMotionEvent, window.DeviceOrientationEvent]) if (E && typeof E.requestPermission === "function") await E.requestPermission(); following = true; } catch { /* camera alone still works */ }
    look();
  } catch (e) { $("seen").textContent = "The camera was not allowed. Allow it in the browser and try again."; }
});
$("tagForm").addEventListener("submit", async (e) => {
  e.preventDefault(); const name = $("tagName").value.trim(); if (!name) return;
  const blob = await frame(640, 0.7); if (!blob) return;
  try { const g = await api(`${path}/tag?name=${encodeURIComponent(name)}`, { method: "POST", body: blob, type: "image/jpeg" }); $("tagName").value = ""; $("seen").textContent = `Tagged: ${g.tagged.name}, ${g.tagged.room}. I will recognise this spot from now on.`; map = null; $("map").replaceChildren(); show(g); }
  catch (err) { $("seen").textContent = err.message; }
});

try {
  show(await api(`${path}/guide`));
  const live = new EventSource(`${path}/position/events`);
  live.onmessage = (m) => { const d = JSON.parse(m.data); if (d.position && !following) { position = d.position; map?.setPosition(position); } if (d.say) $("now").textContent = d.say; };
} catch (e) { $("now").textContent = e.message; }
