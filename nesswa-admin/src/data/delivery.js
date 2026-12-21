// Delivery rules, shared by /admin/delivery and the storefront checkout.
//
// Charges are per state. The customer's chosen state decides what they pay — the PIN code only
// prefills that choice, because Puducherry's PIN codes (605/607/609) sit inside Tamil Nadu's
// 60–64 block and cannot be told apart from a PIN alone.

export const HOME_STATE = 'Tamil Nadu';
export const OTHER_STATES = 'All other states';

export const INDIAN_STATES = [
  'Andhra Pradesh', 'Assam', 'Bihar', 'Chhattisgarh', 'Delhi', 'Goa', 'Gujarat', 'Haryana',
  'Himachal Pradesh', 'Jharkhand', 'Karnataka', 'Kerala', 'Madhya Pradesh', 'Maharashtra',
  'Odisha', 'Puducherry', 'Punjab', 'Rajasthan', 'Tamil Nadu', 'Telangana', 'Uttar Pradesh',
  'Uttarakhand', 'West Bengal',
];

// Only the leading digits that are unambiguous. Puducherry is deliberately absent.
const PIN_PREFIXES = [
  [/^(60|61|62|63|64)/, 'Tamil Nadu'],
  [/^(67|68|69)/, 'Kerala'],
  [/^(56|57|58|59)/, 'Karnataka'],
  [/^(50|51|52|53)/, 'Andhra Pradesh'],
  [/^(40|41|42|43|44)/, 'Maharashtra'],
  [/^(11)/, 'Delhi'],
];

export function stateFromPin(pin) {
  if (!/^\d{6}$/.test(String(pin))) return null;
  return PIN_PREFIXES.find(([re]) => re.test(pin))?.[1] ?? null;
}

const blank = (v) => v === '' || v == null;
const num = (v) => (blank(v) ? null : Number(v));

// The rows a store starts with. Every row is seeded from the flat fee the store charged before
// this page existed, so switching to per-state pricing changes nothing until the rates are edited.
export function seedStates({ deliveryFee = 0, freeDeliveryMin = null } = {}) {
  const base = { fee: deliveryFee, freeAbove: freeDeliveryMin };
  return [
    { name: HOME_STATE, note: 'All 38 districts', time: '2–4 days', ...base },
    { name: 'Puducherry', note: 'Puducherry, Karaikal', time: '4–6 days', ...base },
    { name: 'Kerala', note: 'All districts', time: '4–6 days', ...base },
    { name: 'Karnataka', note: 'All districts', time: '4–6 days', ...base },
    { name: 'Andhra Pradesh', note: 'All districts', time: '4–6 days', ...base },
    { name: OTHER_STATES, note: 'Any state not listed above', time: '5–8 days', ...base },
  ];
}

// The delivery block as stored in settings, filled in from the older flat-fee keys the first time
// this page is opened.
export function deliveryConfig(settings = {}) {
  const saved = settings.delivery ?? {};
  return {
    outsideHomeState: saved.outsideHomeState !== false,
    homeDelivery: saved.homeDelivery !== false,
    storePickup: saved.storePickup !== false,
    states: saved.states?.length ? saved.states : seedStates(settings),
    // Faster delivery near the store, matched on the start of the PIN code. Blank = off.
    local: { pins: '624', time: '2 days', ...saved.local },
    sundays: saved.sundays !== false,
  };
}

export const isFixedRow = (row) => row.name === HOME_STATE || row.name === OTHER_STATES;

export function ruleFor(settings, state) {
  const { states } = deliveryConfig(settings);
  return states.find((s) => s.name === state) ?? states.find((s) => s.name === OTHER_STATES) ?? null;
}

// What this order pays to be delivered. A blank charge means the state is not charged for
// delivery; a blank "free above" means that state never gets free delivery, however large the
// order — which is what the admin page's footnote promises.
export function deliveryQuote(settings, { state, subtotal = 0, method = 'home' } = {}) {
  const config = deliveryConfig(settings);
  if (method === 'pickup') return { fee: 0, free: true, allowed: config.storePickup, time: null, rule: null };

  const rule = ruleFor(settings, state);
  const away = Boolean(state) && state !== HOME_STATE;
  const allowed = config.homeDelivery && (!away || config.outsideHomeState);

  const freeAbove = num(rule?.freeAbove);
  const charge = num(rule?.fee) ?? 0;
  const free = freeAbove != null && subtotal >= freeAbove;

  return { fee: free ? 0 : charge, free, freeAbove, time: rule?.time || null, rule, allowed };
}

// ---------------------------------------------------------------- delivery date

const isPin = (pin) => /^[1-9]\d{5}$/.test(String(pin));

// The longest wait in an admin-written time: "4–6 days" -> 6, "1 week" -> 7. Null when the text
// has no number in it ("Ask us"), in which case the text is shown without a date.
export function maxDays(time) {
  const numbers = String(time ?? '').match(/\d+/g);
  if (!numbers) return null;
  const longest = Math.max(...numbers.map(Number));
  if (/week/i.test(time)) return longest * 7;
  if (/hour|hr/i.test(time)) return Math.ceil(longest / 24);
  return longest;
}

// Counts forward from today. With Sunday delivery off, Sundays are not counted as delivery days.
export function deliveryDate(days, sundays = true, from = new Date()) {
  const date = new Date(from);
  for (let left = days; left > 0;) {
    date.setDate(date.getDate() + 1);
    if (sundays || date.getDay() !== 0) left -= 1;
  }
  return date;
}

const isLocalPin = (local, pin) => String(local.pins ?? '').split(/[\s,]+/).filter(Boolean).some((p) => String(pin).startsWith(p));

// What to tell a customer about a PIN code, entirely from /admin/delivery. Used by the product page
// and checkout so both always give the same answer. `state` is the customer's own choice at
// checkout; without it the state is read from the PIN. Returns null for an invalid PIN.
export function deliveryEstimate(settings, { pin, state, subtotal = 0 } = {}) {
  if (!isPin(pin)) return null;
  const { local, sundays } = deliveryConfig(settings);
  const place = state || stateFromPin(pin);
  const quote = deliveryQuote(settings, { state: place ?? OTHER_STATES, subtotal });
  if (!quote.allowed) return { allowed: false, free: false, time: null, text: `Sorry, we do not deliver to ${place ?? 'this PIN code'} right now.` };

  const nearby = Boolean(local.time) && place === HOME_STATE && isLocalPin(local, pin);
  const time = nearby ? local.time : quote.time;
  const days = maxDays(time);
  const by = days == null ? null
    : deliveryDate(days, sundays).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' });
  return {
    allowed: true,
    free: quote.fee === 0,
    time,
    text: [time && `Delivery in ${time}`, by && `by ${by}`].filter(Boolean).join(' · ') || 'We deliver to this PIN code',
  };
}
