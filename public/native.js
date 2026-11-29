// The door between a native app and these pages. An iPhone app (ARKit, LiDAR) or an Android app (ARCore) can
// show the pages in a web view and feed them what only native code knows: where the phone is, to the step.
//
//   native -> page    window.Settled.pose({x, y, heading_deg})      plan metres, as often as it likes
//                     window.Settled.scanned({unit})                 a scan was uploaded: the page reloads the model
//   page -> native    {type: "guide", case, unit, target: {name, room, x, y}, say}   whenever the next step changes
//                     {type: "need", what: "pose" | "scan"}
//   iPhone:  WKWebView with a script message handler named "settled"
//   Android: a JavascriptInterface named SettledAndroid with a post(String) method
const listeners = { pose: new Set(), scanned: new Set() };
const out = () => window.webkit?.messageHandlers?.settled || (window.SettledAndroid ? { postMessage: (m) => window.SettledAndroid.post(JSON.stringify(m)) } : null);
export const isNative = () => !!out();
export function tell(message) { try { out()?.postMessage(message); } catch { /* the shell is gone: the page keeps working */ } }
export function onPose(fn) { listeners.pose.add(fn); return () => listeners.pose.delete(fn); }
export function onScanned(fn) { listeners.scanned.add(fn); return () => listeners.scanned.delete(fn); }
const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : null);
window.Settled = {
  pose(p) { const x = num(p?.x), y = num(p?.y); if (x == null || y == null) return false; for (const fn of listeners.pose) fn({ x, y, heading_deg: num(p.heading_deg) }); return true; },
  scanned(info) { for (const fn of listeners.scanned) fn(info || {}); return true; },
};
