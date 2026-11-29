// Homes someone adds in the app itself, kept on disk beside the demo data pack.
// A home needs no listing data to work: its rooms and area are enough for a schematic plan, and the owner
// fills in the spots and contacts in the setup page. A demo stay can come with it, so the renter app and
// the live guide can be shown on a home that was just created.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { randomBytes } from "node:crypto";

const clean = (s, n) => String(s ?? "").replace(/[<>\u0000-\u001f]/g, " ").replace(/\s+/g, " ").trim().slice(0, n);
const hex = () => randomBytes(6).toString("hex");
const day = (ms) => new Date(ms).toISOString().slice(0, 10);
const DEFAULT_ROOMS = ["Living and sleeping", "Kitchen", "Bathroom"];
const HALLWAY = /^(hall(way)?|corridor|flur|entrance)$/i;

/**
 * The homes added in the app: `{ units, reservations, conversations }` in one JSON file.
 * Nothing from the demo pack is ever changed; these are loaded on top of it.
 */
export function createUnits(file) {
  const read = () => {
    if (!existsSync(file)) return { units: [], reservations: [], conversations: [] };
    let data;
    try { data = JSON.parse(readFileSync(file, "utf8")); }
    catch { throw Object.assign(new Error("The homes added in the app are not readable (data/units.json). Nothing was changed."), { status: 500 }); }
    return { units: data.units || [], reservations: data.reservations || [], conversations: data.conversations || [] };
  };
  const save = (data) => { mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, JSON.stringify(data, null, 1)); return data; };

  return {
    all: read,
    /** A flat someone typed in, and, when asked, a guest staying in it now so it can be demonstrated. */
    add(input = {}, now = Date.now()) {
      const data = read();
      const name = clean(input.name, 60);
      if (!name) throw Object.assign(new Error("Give the home a name."), { status: 400 });
      const owner = clean(input.owner, 60) || "You";
      const city = clean(input.city, 40) || "Berlin";
      const area = Math.min(500, Math.max(8, Number(input.area) || 45));
      const floor = Math.min(60, Math.max(0, Number(input.floor) || 0));
      const unitNumber = clean(input.unitNumber, 10) || String(data.units.length + 1).padStart(2, "0");
      const location = clean(input.location, 80);
      const ssid = clean(input.ssid, 40), password = clean(input.password, 40), heating = clean(input.heating, 120);
      const phone = (x) => clean(x, 24).replace(/[^\d+ ]/g, "").trim(), ownerPhone = phone(input.ownerPhone), guestPhone = phone(input.guestPhone), guestName = clean(input.guestName, 60) || "Demo Guest";
      const rooms = (Array.isArray(input.rooms) ? input.rooms : String(input.rooms || "").split(","))
        .map((r) => clean(typeof r === "string" ? r : r?.name, 40)).filter((r) => r && !HALLWAY.test(r)).slice(0, 12);
      const names = rooms.length ? rooms : DEFAULT_ROOMS.slice();
      let id = `unt-${hex()}`;
      while (data.units.some((u) => u.resourceId === id)) id = `unt-${hex()}`;
      const unit = {
        resourceId: id, layer: "unit", pmsId: `added.${id}`, idReference: `ADD-${unitNumber}`, parent: `added.${id}`,
        sku: null, category: null, listingType: "entire_home", maxOccupancy: 2, bedrooms: names.filter((n) => /bed|studio|living and sleeping/i.test(n)).length,
        bathrooms: Math.max(1, names.filter((n) => /bath|shower|wc/i.test(n)).length), balconies: names.filter((n) => /balcony|terrace/i.test(n)).length,
        avgRating: null, minNights: 1, maxNights: 365, maxChildrenAllowed: 0, maxInfantsAllowed: 0, maxPetsAllowed: 0,
        profile: {
          name, headline: clean(input.headline, 80) || "Added in the app", description: clean(input.description, 400),
          unitNumber, unitType: "apartment", area, floor, viewType: null, locationInBuilding: location,
          beds: [], rooms: names.map((n) => ({ name: n, type: "room" })),
          facilities: { storage: null, trash: null, parking: null, laundry: null },
          technical: { heating: heating || null, boiler: null, water: null, electrical: null },
          wifiDetails: ssid ? { ssid, password: password || null, routerLocation: clean(input.router, 60) || null, instructions: null } : {},
        },
        nearby: [], pointOfContacts: [], otherDetails: null,
        operationalInfo: { notes: null, faqs: [], checkInHints: null, legacyIds: null },
        accessInfo: { checkInSteps: [] }, equipmentAndAmenities: [],
        city, owner, ownerPhone, propertyName: name, added: true, addedAt: new Date(now).toISOString(),
      };
      data.units.push(unit);

      let reservation = null, conversation = null;
      if (input.demo !== false) {
        const rId = `rsv-${hex()}`, email = `demo-${id.slice(4)}@added.example`, arrival = day(now - 864e5), departure = day(now + 3 * 864e5);
        reservation = {
          resourceId: rId, isCurrent: true, externalId: `demo-${id}`, unitResourceId: id,
          lifecycleState: "confirmed", paymentState: "paid", reservationCreatedAt: new Date(now - 7 * 864e5).toISOString(),
          arrivalDate: arrival, departureDate: departure, checkInTime: "15:00", checkOutTime: "10:00", totalPrice: 0, totalPaid: 0,
          guest: { firstName: guestName.split(" ")[0], lastName: guestName.split(" ").slice(1).join(" "), fullName: guestName, email, phone: guestPhone, country: "DE", city,
            composition: { numberOfGuests: 2, adults: 2, children: 0, infants: 0, pets: 0 }, preferredLanguage: "en" },
          pricing: { accommodation: 0, nightlyRate: 0, taxAmount: 0, cleaningFee: 0, securityDepositFee: 0, currency: "EUR", extras: [] },
          operationalData: { guestNotes: "A demo stay added with this home.", invoiceTo: null },
          sourcePms: "app", channelName: "direct", listingName: name, added: true,
        };
        const at = new Date(now - 2 * 3600e3).toISOString(), cid = `cnv-${hex()}`;
        conversation = {
          id: cid, source: "app", externalId: null, reservationResourceId: rId, listingId: null, type: "app",
          recipientEmail: email, recipientName: guestName, hostEmail: "ops@arbio.example", guestEmail: email,
          hasUnreadMessages: false, messageSentOn: at, messageReceivedOn: at, latestActivityAt: at,
          organisationId: "added", added: true,
          messages: [{ id: `msg-${hex()}`, conversationId: cid, body: `Hi! We just checked in to ${name}. Everything looks good so far.`,
            isIncoming: true, isSeen: true, status: "sent", communicationType: "app", sentViaChannelManager: false,
            isAutomation: false, date: at, attachments: [], sentBy: "Guest" }],
        };
        data.reservations.push(reservation);
        data.conversations.push(conversation);
      }
      save(data);
      return { unit, reservation, conversation };
    },
    /** Removes a home added in the app, its demo stay and its chat. Homes from the demo pack are refused. */
    remove(id) {
      const data = read(), unit = data.units.find((u) => u.resourceId === id);
      if (!unit) return null;
      const keeps = new Set(data.reservations.filter((r) => r.unitResourceId === id).map((r) => r.resourceId));
      data.units = data.units.filter((u) => u.resourceId !== id);
      data.reservations = data.reservations.filter((r) => r.unitResourceId !== id);
      data.conversations = data.conversations.filter((c) => !keeps.has(c.reservationResourceId));
      save(data);
      return unit;
    },
  };
}
