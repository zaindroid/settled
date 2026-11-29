// Common problems a renter can often fix alone, as short spoken steps at one spot of the flat.
// The guide first walks them to the spot, then says one step at a time; "done" moves on. If it still does not
// work at the end, it becomes a case with what was already tried, and the owner's contact gets the ticket.
import { unit } from "./world.mjs";

/** Each fix: what it is for, which spot it needs (by meaning), and its steps. `{ssid}` and `{password}` come from the flat. */
export const FIXES = {
  hot_water: { title: "No hot water", icon: "🚿", spot: /hot water|boiler|heating|therme/i, problem: "There is no hot water",
    steps: ["Look at the boiler display. Is there an error, like F.28?", "Press and hold the reset button, the flame symbol, for 3 seconds.", "Wait 2 minutes. Then run a hot tap for one minute."] },
  heating: { title: "Heating is off", icon: "🔥", spot: /heating|boiler|therme/i, problem: "The heating does not work",
    steps: ["Turn the radiator knobs to 4 or 5.", "Look at the boiler display. If it shows an error, hold the reset button for 3 seconds.", "Wait 10 minutes. The radiators should get warm."] },
  router: { title: "Restart the router", icon: "📶", spot: /wi-?fi|router|internet/i, problem: "The internet does not work",
    steps: ["Unplug the router's power cable.", "Wait 10 seconds. Then plug it back in.", "Wait 2 minutes, until the lights stay on.", "Join {ssid}. The password is {password}."] },
  power: { title: "Power is out", icon: "⚡", spot: /main switch|fuse|power/i, problem: "The power is out",
    steps: ["Open the fuse box.", "Find the switch that is down.", "Push it back up. If it drops again, unplug what you switched on last."] },
  leak: { title: "Water leak", icon: "🚰", spot: /water stop|stopcock|valve/i, problem: "Water is leaking", urgent: true,
    steps: ["Turn the water stop clockwise, until it stops.", "Put a towel under the leak. We are calling a plumber now."] },
};

/** The fixes this flat can do: those whose spot the owner set up. */
export const fixesFor = (kit) => Object.entries(FIXES).map(([id, f]) => ({ id, title: f.title, icon: f.icon, spot: kit.spots.find((s) => f.spot.test(s.name)) || null })).filter((f) => f.spot);

/** Which fix a renter's words point to: "the shower is cold", "internet is down", "Strom ist weg". */
export function fixSaid(text) {
  const t = String(text || "").toLowerCase();
  if (/leak|leck|flood|wasser läuft|water (is )?(running|everywhere)/.test(t)) return "leak";
  if (/hot water|shower.*cold|cold.*shower|warmwasser|kein warmes/.test(t)) return "hot_water";
  if (/heat|heizung|radiator|freezing|cold in/.test(t)) return "heating";
  if (/internet|wi-?fi|wlan|router|no connection/.test(t)) return "router";
  if (/power|strom|electric|no light|fuse|sicherung/.test(t)) return "power";
  return null;
}

/** The steps of a fix for this flat, with its own Wi-Fi details and the owner's note on the spot. */
export function fixSteps(w, unitId, fixId, spot) {
  const f = FIXES[fixId], wifi = unit(w, unitId)?.profile?.wifiDetails || {};
  const fill = (s) => s.replace("{ssid}", wifi.ssid || "the flat's network").replace("{password}", wifi.password || "on the router sticker");
  const steps = f.steps.map(fill);
  if (spot?.note && spot.source === "owner" && !/password/i.test(spot.note)) steps.unshift(spot.note.replace(/\.$/, "") + ".");   // what the owner wrote about this spot comes first
  return steps;
}

/** What to tell the team when the fix did not work: the problem and what was tried. */
export const fixReport = (fixId, steps) => `${FIXES[fixId].problem}. I tried the guide: ${steps.map((s) => s.replace(/\.$/, "")).join("; ")}. It still does not work.`;
