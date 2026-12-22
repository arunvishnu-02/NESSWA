import { cityOf } from '../services/orders';

// Everything the Reports page shows is derived from the orders themselves — there is no separate
// analytics store. Cancelled orders are excluded from every figure; a cancelled order is not a
// sale, and counting it would overstate revenue and sizes alike.

const DAY = 86400000;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export const RANGES = {
  '7': '7 days',
  '30': '30 days',
  '90': '90 days',
  year: 'This year',
};

const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const dayMonth = (d) => `${d.getDate()} ${MONTHS[d.getMonth()]}`;
const startOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const piecesIn = (o) => o.items?.reduce((n, i) => n + (i.qty ?? 0), 0) ?? 0;

// The window the page is reporting on, plus the equally long window before it that the KPI
// deltas compare against.
export function resolveRange(range, custom) {
  const now = new Date();
  if (range === 'custom' && custom?.from && custom?.to) {
    const from = new Date(`${custom.from}T00:00:00`);
    const to = new Date(`${custom.to}T23:59:59`);
    const y = from.getFullYear(); const m = from.getMonth();
    // A year, a month or a day is compared with the one before it, not with a window of the same length.
    if (custom.kind === 'year') return { from, to, previousFrom: new Date(y - 1, 0, 1), previousTo: new Date(y - 1, 11, 31, 23, 59, 59), label: String(y), compare: 'last year' };
    if (custom.kind === 'month') return { from, to, previousFrom: new Date(y, m - 1, 1), previousTo: new Date(y, m, 0, 23, 59, 59), label: `${MONTH_NAMES[m]} ${y}`, compare: 'last month' };
    const span = Math.max(to - from, DAY);
    return { from, to, previousFrom: new Date(from.getTime() - span), previousTo: from, compare: 'the day before', label: custom.from === custom.to ? `${dayMonth(from)} ${y}` : `${dayMonth(from)} – ${dayMonth(to)}` };
  }
  if (range === 'year') {
    const from = new Date(now.getFullYear(), 0, 1);
    return { from, to: now, previousFrom: new Date(now.getFullYear() - 1, 0, 1), previousTo: new Date(now.getFullYear() - 1, now.getMonth(), now.getDate()), label: `1 Jan – ${dayMonth(now)} ${now.getFullYear()}` };
  }
  const days = Number(range) || 30;
  const from = startOfDay(new Date(now.getTime() - (days - 1) * DAY));
  return {
    from,
    to: now,
    previousFrom: new Date(from.getTime() - days * DAY),
    previousTo: from,
    label: `${dayMonth(from)} – ${dayMonth(now)} ${now.getFullYear()}`,
    days,
  };
}

// Splits the window into calendar weeks for the bar chart. Short ranges get one bar per day
// instead, because a 7-day range drawn as a single bar says nothing.
function buildBuckets(from, to) {
  const span = to - from;
  const buckets = [];
  // A whole year: one bar per calendar month.
  if (span > 300 * DAY) {
    for (let m = 0; m < 12; m += 1) {
      buckets.push({ start: new Date(from.getFullYear(), m, 1), end: new Date(from.getFullYear(), m + 1, 0, 23, 59, 59), label: MONTHS[m] });
    }
    return buckets;
  }
  if (span <= 8 * DAY) {
    for (let t = startOfDay(from).getTime(); t <= to.getTime(); t += DAY) {
      const d = new Date(t);
      buckets.push({ start: d, end: new Date(t + DAY - 1), label: dayMonth(d) });
    }
    return buckets;
  }
  const weekMs = 7 * DAY;
  const weeks = Math.min(Math.ceil(span / weekMs), 12);
  const step = span / weeks;
  for (let i = 0; i < weeks; i += 1) {
    const start = new Date(from.getTime() + i * step);
    const end = new Date(i === weeks - 1 ? to.getTime() : from.getTime() + (i + 1) * step - 1);
    buckets.push({ start, end, label: `${dayMonth(start)}–${dayMonth(end)}` });
  }
  return buckets;
}

const rank = (map, toEntry) => Object.entries(map).map(toEntry).sort((a, b) => b.value - a.value);

export function buildReport(orders, { from, to, previousFrom, previousTo }) {
  const sold = orders.filter((o) => !['Cancelled', 'Awaiting payment'].includes(o.status));
  const within = (o, a, b) => {
    const t = new Date(o.createdAt).getTime();
    return t >= a.getTime() && t <= b.getTime();
  };
  const current = sold.filter((o) => within(o, from, to));
  const previous = sold.filter((o) => within(o, previousFrom, previousTo));

  const revenue = current.reduce((n, o) => n + (o.total ?? 0), 0);
  const previousRevenue = previous.reduce((n, o) => n + (o.total ?? 0), 0);
  const pieces = current.reduce((n, o) => n + piecesIn(o), 0);

  // --- weekly paid online vs cash on delivery --------------------------------------
  const weeks = buildBuckets(from, to).map((b) => {
    const inBucket = current.filter((o) => within(o, b.start, b.end));
    return {
      label: b.label,
      online: inBucket.filter((o) => o.paymentKind !== 'cod').reduce((n, o) => n + (o.total ?? 0), 0),
      cod: inBucket.filter((o) => o.paymentKind === 'cod').reduce((n, o) => n + (o.total ?? 0), 0),
    };
  });

  // --- best sellers ---------------------------------------------------------------
  const productMap = {};
  for (const o of current) {
    for (const i of o.items ?? []) {
      const entry = productMap[i.name] ?? { qty: 0, revenue: 0 };
      entry.qty += i.qty ?? 0;
      entry.revenue += i.price ?? 0;
      productMap[i.name] = entry;
    }
  }
  const bestSellers = rank(productMap, ([name, s]) => ({ name, qty: s.qty, revenue: s.revenue, value: s.revenue })).slice(0, 5);

  // --- pack sizes sold -------------------------------------------------------------
  // The pack size is always the last part of a variant label ("500g", "Mango · 200g").
  const sizeMap = {};
  for (const o of current) {
    for (const i of o.items ?? []) {
      const size = String(i.variant ?? '').split('·').pop().trim();
      if (size) sizeMap[size] = (sizeMap[size] ?? 0) + (i.qty ?? 0);
    }
  }
  const sizes = Object.entries(sizeMap).map(([size, qty]) => ({ size, qty })).sort((a, b) => b.qty - a.qty).slice(0, 8);
  const sizedPieces = Object.values(sizeMap).reduce((n, q) => n + q, 0);
  const topSize = sizes[0]?.size ?? '';
  const bigTwoPct = sizedPieces ? Math.round(((sizes[0]?.qty ?? 0) / sizedPieces) * 100) : 0;

  // --- payment mix ----------------------------------------------------------------
  const paymentMap = {};
  for (const o of current) paymentMap[o.method ?? 'Other'] = (paymentMap[o.method ?? 'Other'] ?? 0) + 1;
  const payments = rank(paymentMap, ([method, count]) => ({ method, count, value: count }))
    .map((p) => ({ ...p, pct: current.length ? Math.round((p.count / current.length) * 100) : 0 }));

  // --- cities ---------------------------------------------------------------------
  const cityMap = {};
  for (const o of current) {
    const city = (o.deliveryType === 'Store pickup' ? 'Store pickup' : cityOf(o)) || 'Unknown';
    cityMap[city] = (cityMap[city] ?? 0) + 1;
  }
  const cities = rank(cityMap, ([name, count]) => ({ name, count, value: count }))
    .slice(0, 6)
    .map((c) => ({ ...c, pct: current.length ? Math.round((c.count / current.length) * 100) : 0 }));

  // --- customers ------------------------------------------------------------------
  const customerMap = {};
  for (const o of current) {
    const key = o.mobile || o.customerName;
    const entry = customerMap[key] ?? { name: o.customerName, city: cityOf(o), orders: 0, spend: 0 };
    entry.orders += 1;
    entry.spend += o.total ?? 0;
    customerMap[key] = entry;
  }
  const customers = rank(customerMap, ([, c]) => ({ ...c, value: c.spend })).slice(0, 5);

  // --- replacements -----------------------------------------------------------------
  // Recorded on the orders themselves by the Start replacement action (see services/orders.js).
  const exchanged = current.filter((o) => o.exchange);
  const reasonMap = {};
  for (const o of exchanged) reasonMap[o.exchange.reason] = (reasonMap[o.exchange.reason] ?? 0) + 1;
  const exchangeReasons = rank(reasonMap, ([reason, count]) => ({ reason, count, value: count }));
  const sizeReasons = exchanged.filter((o) => /small|big/i.test(o.exchange.reason)).length;

  return {
    orders: current,
    revenue,
    revenueDelta: previousRevenue ? Math.round(((revenue - previousRevenue) / previousRevenue) * 100) : null,
    orderCount: current.length,
    orderDelta: current.length - previous.length,
    pieces,
    bigTwoPct,
    topSize,
    weeks,
    bestSellers,
    sizes,
    payments,
    cities,
    customers,
    exchanges: exchanged.length,
    exchangeRate: current.length ? Math.round((exchanged.length / current.length) * 1000) / 10 : 0,
    exchangeReasons,
    // A strict majority — "mostly size" should not be claimed on an even split.
    mostlySize: exchanged.length > 0 && sizeReasons > exchanged.length / 2,
  };
}

// Rounds the chart's top gridline up to a clean number so the axis labels stay readable.
export function axisTop(max) {
  if (max <= 0) return 1000;
  const magnitude = 10 ** Math.floor(Math.log10(max));
  return Math.ceil(max / (magnitude / 2)) * (magnitude / 2);
}

export const shortInr = (n) => {
  if (n >= 10000000) return `₹${Math.round((n / 10000000) * 10) / 10}Cr`;
  if (n >= 100000) return `₹${Math.round((n / 100000) * 10) / 10}L`;
  if (n >= 1000) return `₹${Math.round(n / 1000)}K`;
  return `₹${n}`;
};

// The month-by-month list in the period picker: how many orders and how much money each month of a
// year brought in. Counts the same orders the report counts (not cancelled, not awaiting payment).
export function monthStats(orders, year) {
  const stats = Array.from({ length: 12 }, () => ({ orders: 0, revenue: 0 }));
  for (const o of orders) {
    if (['Cancelled', 'Awaiting payment'].includes(o.status)) continue;
    const d = new Date(o.createdAt);
    if (d.getFullYear() !== year) continue;
    stats[d.getMonth()].orders += 1;
    stats[d.getMonth()].revenue += o.total ?? 0;
  }
  return stats;
}
