// The on-site guide on a phone: where to go in the flat, what to do there, the photo that proves it.
// Works in any phone browser. Where you are comes from a tap on the plan, the room you name (typed or
// spoken), the photo you take, and, if you allow it, your steps and the compass in between.
import { $, el, api } from "./dom.js";
import { mountMap } from "./map.js";
import { advance, createStepDetector, compassOf } from "./pose.js";
import { onPose, tell, isNative } from "./native.js";

const id = new URLSearchParams(location.search).get("case") || "";
const path = `api/cases/${encodeURIComponent(id)}`;
$("three").href = `${path}/twin`;   // the same flat as a 3D page, for anyone who wants to look around
// back to the app the person came from (only a page of this app)
const back = new URLSearchParams(location.search).get("back") || "";
if (/^(guest|owner|setup|field|desk)\.html(\?[\w=&%.-]*)?$/.test(back)) $("back").href = back;
let guide = null, map = null, position = null, heading = null, following = false;

function show(g) {
  tellNative(g);
  queueMicrotask(() => map?.setRoute(g.route?.points || null));
  guide = g; position = g.position || position;
  $("flat").textContent = g.unit; $("what").textContent = g.title;
  $("now").textContent = g.say;
  announce();
  const t = g.next;
  $("why").textContent = t ? `${t.who === "guest" ? "For the guest" : t.who === "cleaner" ? "For the cleaner" : "For the person on site"} · ${t.pinName}, ${t.room}${position?.reason ? ` · you: ${position.reason}` : ""}` : "";
  $("photoLabel").hidden = !t?.photo;
  const stepping = ["fix", "find"].includes(g.category), finished = stepping && !t && g.tasks.length > 0;
  $("next").hidden = !stepping || !t || !!t.photo;
  $("next").textContent = g.category === "find" ? "I'm there ✓" : "Done ✓";
  $("worked").hidden = $("notworked").hidden = !(g.category === "fix" && finished) || resulted;
  if (t?.photo) $("photoLabel").firstChild.textContent = t.photo.ask;
  if (!map) {
    map = mountMap($("map"), g.outline, { onTap: (p) => move({ ...p, heading_deg: heading, source: "tap" }), height: innerWidth >= 980 ? 560 : 340 });
    $("rooms").replaceChildren(...g.outline.rooms.map((r) => el("button", { class: "chip", type: "button", "data-room": r.id, text: r.name, onclick: () => move({ room: r.id, source: "room" }) })));
    $("planNote").textContent = g.schematic ? "This plan is drawn from the flat's room list and area. It shows the right rooms, not exact walls." : "";
  }
  map.setPins(g.pins.map((p) => ({ name: p.name, x: p.x, y: p.y, kind: t && p.id === t.pin ? "open" : g.tasks.some((k) => k.pin === p.id && k.done) ? "done" : "hazard" })).concat(g.tasks.filter((k) => !g.pins.some((p) => p.id === k.pin)).map((k) => ({ name: k.pinName, x: k.x, y: k.y, kind: k.done ? "done" : k === t ? "open" : "hazard" }))));
  map.setPosition(position);
  for (const chip of $("rooms").children) chip.dataset.on = position?.room === chip.dataset.room ? "1" : "";
  $("where").textContent = position?.roomName ? `You are in: ${position.roomName}.` : "Tap the plan where you are, or tell me the room.";
  $("tasks").replaceChildren(...(g.tasks.length ? g.tasks.map((k) => el("div", { class: "task", "data-state": k.done ? "done" : k === t ? "now" : "" }, el("span", { class: "dot" }),
    el("div", null, el("div", { class: "t", text: `${k.pinName} · ${k.room}` }), el("div", { class: "d", text: k.say }), k.check && !k.done ? el("div", { class: "d", text: `Photo not accepted: ${k.check.problems.join(", ")}.` }) : null))) : [el("p", { class: "note", text: "Nothing has to be done in the flat for this case." })]));
}
// Inside the native app the phone's own tracking says where it is: no camera looks, no step counting.
let poseSent = 0, lastTold = "";
onPose((p) => { if (performance.now() - poseSent < 250) return; poseSent = performance.now(); move({ ...p, source: "xr" }); });
function tellNative(g) { const t = g?.next, key = `${t?.id}|${g?.say}`; if (!isNative() || key === lastTold) return; lastTold = key; tell({ type: "guide", case: id, unit: g.unit, target: t ? { name: t.pinName, room: t.room, x: t.x, y: t.y } : null, say: g.say, route: g.route?.points || null }); }
async function move(spot) { try { show(await api(`${path}/position`, { method: "POST", json: spot })); } catch (e) { $("where").textContent = e.message; } }

// Read aloud. The server speaks the instruction in the guest's language (Gradium); when that is not there
// or too slow, the browser's own voice says it. Phones only play sound after a tap, so the first tap on any
// button "unlocks" one audio element that is reused for every later sentence.
const LOCALE = { en: "en-GB" };   // the server sends the locale of the guest's language with every view
const player = new Audio(); player.preload = "auto"; player.setAttribute("playsinline", "");
const SILENCE = "data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA=";
let unlocked = false, speakTurn = 0, serverVoice = true;
function unlock() {
  if (unlocked) return; unlocked = true;
  try { player.src = SILENCE; player.play().catch(() => {}); } catch { /* no sound on this device */ }
  try { if ("speechSynthesis" in window) { const u = new SpeechSynthesisUtterance(" "); u.volume = 0; speechSynthesis.speak(u); } } catch { /* fine */ }
}
function browserVoice(text, done = () => {}) {
  if (!("speechSynthesis" in window)) return done();
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text); u.lang = guide?.sayLocale || LOCALE[guide?.sayLanguage] || "en-GB"; u.rate = 0.98; u.onend = done; u.onerror = done; speechSynthesis.speak(u);
}
// The voice guide: once started, every new instruction is spoken by itself. The text is only a caption.
let voiceOn = false, lastSpoken = "";
const orbState = (s) => { $("orb").dataset.state = s; $("state").textContent = { idle: "Tap. I'll talk you there.", speaking: "Speaking…", listening: "Guiding you. Walk, I'll tell you what's next.", asking: "Listening…" }[s]; };
function announce(force = false) {
  if (!voiceOn) return;
  const text = $("now").textContent;
  if (text && (force || text !== lastSpoken)) { lastSpoken = text; speak(); }
}
async function speak() {
  const text = $("now").textContent, turn = ++speakTurn;
  if (!text) return;
  const done = () => { if (turn === speakTurn) { orbState(voiceOn ? "listening" : "idle"); handsFree(); } };
  orbState("speaking");
  try { speechSynthesis?.cancel(); player.pause(); } catch { /* nothing was playing */ }
  if (serverVoice) {
    try {
      const control = new AbortController(), timer = setTimeout(() => control.abort(), 6000);
      const res = await fetch(`${path}/speak`, { signal: control.signal }); clearTimeout(timer);
      if (res.status === 503) serverVoice = false;
      if (res.ok && turn === speakTurn) { const url = URL.createObjectURL(await res.blob()); player.src = url; player.onended = () => { URL.revokeObjectURL(url); done(); }; await player.play(); return; }
    } catch { /* fall back to the browser's voice below */ }
  }
  if (turn === speakTurn) browserVoice(text, done); else done();
}
$("orb").addEventListener("click", () => {
  unlock();
  if (!voiceOn) { voiceOn = true; $("orb").setAttribute("aria-label", "Repeat"); if (!stream && navigator.mediaDevices?.getUserMedia) $("live").click(); }   // the same tap starts the camera and the sensors
  announce(true);
});
document.addEventListener("pointerdown", unlock, { once: true, capture: true });

// where you are, from what you say
$("sayForm").addEventListener("submit", async (e) => {
  e.preventDefault(); const text = $("said").value.trim(); if (!text) return;
  $("said").value = "";
  // anything said while being guided goes to the voice agent: where am I, how far, I am there, I am lost, or a room
  try { const g = await api(`${path}/ask`, { method: "POST", json: { text } }); show(g); if (g.answer) $("now").textContent = g.answer; announce(true); if (g.look) startLooking(); } catch (err) { $("where").textContent = err.message; }
});
const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
$("talk").hidden = !Recognition;
// ---- stepping through a fix: by tap or by voice ----
let resulted = false, listening = false;
const DONE = /\b(done|next|ok|okay|yes|yeah|got it|i'?m there|fertig|weiter|erledigt|ja|fatto|avanti|sì|si|listo|hecho)\b/i;
const WORKS = /\b(it )?(works|working|fixed|funktioniert|geht wieder|funziona)\b/i, NOT = /\b(still|not|doesn'?t|does not|no\b|nein|geht nicht|non)\b/i;
async function stepDone() {
  const t = guide?.next; if (!t) return;
  try { show(await api(`${path}/guide/${encodeURIComponent(t.id)}/done`, { method: "POST", json: {} })); } catch (e) { $("where").textContent = e.message; }
  if (!guide.next && guide.category === "fix") { $("now").textContent = "Did it work?"; announce(true); }
  else if (!guide.next && guide.category === "find") { $("now").textContent = "You found it."; announce(true); }
}
async function result(worked) {
  resulted = true; $("worked").hidden = $("notworked").hidden = true;
  try { const r = await api(`${path}/fix/result`, { method: "POST", json: { worked } }); $("now").textContent = r.say; } catch (e) { $("now").textContent = e.message; }
  announce(true);
}
$("next").addEventListener("click", () => { unlock(); voiceOn = true; stepDone(); });
$("worked").addEventListener("click", () => { unlock(); voiceOn = true; result(true); });
$("notworked").addEventListener("click", () => { unlock(); voiceOn = true; result(false); });
/** What was heard while stepping: "done", "it works", "still not working". Anything else is a place ("I'm in the kitchen"). */
function heardStep(text) {
  if (guide?.category === "fix" && !guide.next && !resulted) { if (WORKS.test(text) && !NOT.test(text)) return result(true), true; if (NOT.test(text)) return result(false), true; }
  if (guide?.next && !guide.next.photo && ["fix", "find"].includes(guide.category) && DONE.test(text)) return stepDone(), true;
  return false;
}
// after a step is spoken, listen once for the answer, so nobody has to touch the phone
function handsFree() {
  if (!Recognition || !voiceOn || listening || !["fix", "find"].includes(guide?.category) || resulted || (guide.next && guide.next.photo)) return;
  if (!guide.next && guide.category !== "fix") return;
  const r = new Recognition(); r.lang = guide?.locale || "en-GB"; r.interimResults = false; listening = true; orbState("asking");
  r.onresult = (ev) => { const text = ev.results[0][0].transcript; if (!heardStep(text)) { $("said").value = text; $("sayForm").requestSubmit(); } };
  r.onend = () => { listening = false; if ($("orb").dataset.state === "asking") orbState("listening"); };
  r.onerror = () => { listening = false; };
  try { r.start(); } catch { listening = false; }
}
$("talk").addEventListener("click", () => {
  unlock(); voiceOn = true; orbState("asking");
  const r = new Recognition(); r.lang = guide?.locale || "en-GB"; r.interimResults = false; $("talk").dataset.on = "1";
  r.onresult = (ev) => { const text = ev.results[0][0].transcript; if (!heardStep(text)) { $("said").value = text; $("sayForm").requestSubmit(); } };
  r.onend = () => { $("talk").dataset.on = ""; if ($("orb").dataset.state === "asking") orbState("listening"); }; r.onerror = () => { $("talk").dataset.on = ""; $("where").textContent = "I did not hear that. Type it instead."; };
  r.start();
});

// steps and compass between the fixes. iPhone asks for permission, and only from a tap: the request has to
// start inside the tap, before anything else is awaited.
function askMotion() {
  const asks = [window.DeviceMotionEvent, window.DeviceOrientationEvent].filter((E) => E && typeof E.requestPermission === "function").map((E) => E.requestPermission().catch(() => "denied"));
  return Promise.all(asks).then((answers) => answers.every((a) => a === "granted"));
}
$("follow").addEventListener("click", async () => {
  if (following) { following = false; $("follow").dataset.on = ""; $("follow").textContent = "Follow my steps"; return; }
  if (!position) { $("where").textContent = "First tap the plan where you are. Then I can follow your steps."; return; }
  if (!(await askMotion())) { $("where").textContent = "Motion access was not allowed. Tap the plan instead."; return; }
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

// the proof photo. A phone photo is 3 to 12 MB (and HEIC on some iPhones): it is drawn onto a canvas and sent
// as a JPEG of at most 1600 px, which every phone browser can do.
async function shrink(file, max = 1600) {
  try {
    const bitmap = "createImageBitmap" in window ? await createImageBitmap(file, { imageOrientation: "from-image" }).catch(() => null) : null;
    const img = bitmap || await new Promise((done, fail) => { const i = new Image(); i.onload = () => done(i); i.onerror = fail; i.src = URL.createObjectURL(file); });
    const w = img.width || img.naturalWidth, h = img.height || img.naturalHeight, k = Math.min(1, max / Math.max(w, h));
    const c = document.createElement("canvas"); c.width = Math.round(w * k); c.height = Math.round(h * k); c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
    const blob = await new Promise((done) => c.toBlob(done, "image/jpeg", 0.82));
    return blob || file;
  } catch { return file; }
}
$("photo").addEventListener("change", async () => {
  const file = $("photo").files[0], t = guide?.next; if (!file || !t) return;
  const box = $("result"); box.hidden = false; box.dataset.ok = ""; box.textContent = "Checking the photo…";
  try {
    const small = await shrink(file);
    const g = await api(`${path}/guide/${encodeURIComponent(t.id)}/photo`, { method: "POST", body: small, type: small.type || "image/jpeg" });
    box.dataset.ok = g.result.done ? "1" : "0"; box.textContent = g.result.done ? "Photo accepted. That step is done." : `Please take it again: ${g.result.problems.join(", ")}.`;
    show(g); if (g.result.done) speak();
  } catch (e) { box.dataset.ok = "0"; box.textContent = e.message; }
  $("photo").value = "";
});
$("speak").addEventListener("click", () => { unlock(); voiceOn = true; announce(true); });

// ---- live camera: a frame every second or so says which room and which landmarks are in view ----
let stream = null, looking = false, lastSaid = "", lookTimer = 0, lookMs = 0;
/** The camera looks around by itself: started, or one look now when it already runs. */
function startLooking() { if (!stream) { if (navigator.mediaDevices?.getUserMedia) $("live").click(); } else { clearTimeout(lookTimer); look(); } }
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
        const t0 = performance.now(), g = await api(`${path}/see${heading != null ? `?heading=${Math.round(heading)}` : ""}`, { method: "POST", body: blob, type: "image/jpeg" });
        const s = g.seen; lookMs = Math.round(performance.now() - t0);
        $("seen").textContent = s.match ? `This is the tagged spot: ${s.match.name}.` : s.visible.length ? `I see: ${s.visible.map((v) => v.name).join(", ")}.` : s.room ? `This looks like the ${g.outline.rooms.find((r) => r.id === s.room)?.name.toLowerCase()}.` : "I cannot tell yet. Point the camera into the room.";
        $("seen").textContent += ` (${lookMs} ms)`;
        if (s.moved) position = g.position;
        show(g);
        // show() spoke it if the instruction changed
      }
    } catch (e) { $("seen").textContent = e.message; }
    looking = false;
  }
  lookTimer = setTimeout(look, 700);
}
let wake = null;
const stopCamera = () => { stream?.getTracks().forEach((t) => t.stop()); stream = null; clearTimeout(lookTimer); $("video").hidden = true; $("tagForm").hidden = true; $("live").dataset.on = ""; $("live").textContent = "Live camera"; wake?.release?.().catch(() => {}); wake = null; };
$("live").addEventListener("click", async () => {
  if (stream) return stopCamera();
  if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) { $("seen").textContent = "This browser gives no camera to this page. Open the https link in Safari or Chrome itself, not inside another app."; return; }
  const motion = askMotion();   // started inside the tap, see above
  try {
    try { stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false }); }
    catch (e) { if (e.name !== "OverconstrainedError" && e.name !== "NotFoundError") throw e; stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false }); }
    const v = $("video"); v.setAttribute("playsinline", ""); v.setAttribute("autoplay", ""); v.muted = true; v.srcObject = stream; v.hidden = false;
    await v.play().catch(() => {});
    $("tagForm").hidden = false; $("live").dataset.on = "1"; $("live").textContent = "Stop camera"; lastSaid = $("now").textContent;
    stream.getVideoTracks()[0]?.addEventListener("ended", stopCamera);
    try { wake = await navigator.wakeLock?.request("screen"); } catch { /* the screen may dim, the camera still works */ }
    motion.then((ok) => { following = ok || following; if (!ok && "DeviceMotionEvent" in window && typeof window.DeviceMotionEvent.requestPermission !== "function") following = true; });
    look();
  } catch (e) {
    stream = null;
    $("seen").textContent = e.name === "NotAllowedError" ? "The camera was not allowed. Allow it for this page in the browser settings and tap again." : e.name === "NotReadableError" ? "Another app is using the camera. Close it and tap again." : "No camera could be started on this device.";
  }
});
document.addEventListener("visibilitychange", async () => { if (stream && document.visibilityState === "visible" && !wake) { try { wake = await navigator.wakeLock?.request("screen"); } catch { /* fine */ } } });
$("tagForm").addEventListener("submit", async (e) => {
  e.preventDefault(); const name = $("tagName").value.trim(); if (!name) return;
  const blob = await frame(640, 0.7); if (!blob) return;
  try { const g = await api(`${path}/tag?name=${encodeURIComponent(name)}`, { method: "POST", body: blob, type: "image/jpeg" }); $("tagName").value = ""; $("seen").textContent = `Tagged: ${g.tagged.name}, ${g.tagged.room}. I will recognise this spot from now on.`; map = null; $("map").replaceChildren(); show(g); }
  catch (err) { $("seen").textContent = err.message; }
});

try {
  show(await api(`${path}/guide`));
  const live = new EventSource(`${path}/position/events`);
  live.onmessage = (m) => { const d = JSON.parse(m.data); if (d.position && !following) { position = d.position; map?.setPosition(position); } if ("route" in d) { map?.setRoute(d.route?.points || null); if (guide) guide.route = d.route; } if (d.say) { $("now").textContent = d.say; if (guide) guide.sayLanguage = d.sayLanguage || guide.sayLanguage; announce(); } };
} catch (e) { $("now").textContent = e.message; }

// the language to be guided in: the one the guest wrote in, or picked here. Speaking another one switches it too.
(async () => {
  try {
    const { languages } = await api("api/languages"), pick = $("lang");
    pick.replaceChildren(...languages.map((l) => el("option", { value: l.code, text: l.name })));
    const sync = () => { if (guide?.language) pick.value = guide.language; };
    sync(); setInterval(sync, 2000); pick.hidden = false;
    pick.addEventListener("change", async () => { try { const g = await api(`${path}/language`, { method: "POST", json: { language: pick.value } }); show(g); announce(true); } catch (e) { $("where").textContent = e.message; } });
  } catch { /* the guide works in the language it has */ }
})();
