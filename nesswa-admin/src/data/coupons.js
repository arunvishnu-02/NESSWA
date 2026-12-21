import { inr } from './products.js';

// Coupon rules shared by the admin panel (/admin/coupons) and the shopper-facing cart, so a code
// that reads "Scheduled" in admin is also the one the cart refuses, for the same reason.

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export const rowToCoupon = (row) => ({
  code: row.code,
  kind: row.kind ?? 'percent',
  percent: row.percent,
  amount: row.amount,
  minOrder: row.min_order ?? 0,
  // Dates are plain YYYY-MM-DD; any time part that comes with them is dropped.
  startsAt: row.starts_at ? String(row.starts_at).slice(0, 10) : row.starts_at,
  endsAt: row.ends_at ? String(row.ends_at).slice(0, 10) : row.ends_at,
  appliesTo: row.applies_to,
  usageLimit: row.usage_limit,
  usedCount: row.used_count ?? 0,
  active: row.active !== false,
  // true: follows its Starts / Ends dates by itself. false (manual): only the on/off switch counts.
  autoSchedule: row.auto_schedule !== false,
  createdAt: row.created_at,
});

// Dates are stored as plain YYYY-MM-DD, so comparing them as strings is the whole calendar
// calculation — no timezone to get wrong.
export const todayISO = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

export const COUPON_TABS = ['All', 'Active', 'Scheduled', 'Expired'];

export function couponStatus(c, on = todayISO()) {
  if (!c.active) return 'Off';
  if (c.autoSchedule !== false) {
    if (c.startsAt && on < c.startsAt) return 'Scheduled';
    if (c.endsAt && on > c.endsAt) return 'Expired';
  }
  if (c.usageLimit != null && c.usedCount >= c.usageLimit) return 'Expired';
  return 'Active';
}

// 'Off' has no tab of its own — an off coupon is only listed under All.
export const statusClass = (status, s) => ({
  Active: s.stActive,
  Scheduled: s.stScheduled,
  Expired: s.stExpired,
  Off: s.stOff,
}[status] ?? '');

export const discountLabel = (c) => (c.kind === 'amount' ? `${inr(c.amount)} off` : `${c.percent}% off`);

export const offerLabel = (c) => `${discountLabel(c)} ${c.appliesTo || 'everything'}`;

const dayMonth = (iso) => {
  const [, m, d] = iso.split('-');
  return `${Number(d)} ${MONTHS[Number(m) - 1]}`;
};

export function validLabel(c) {
  if (!c.startsAt && !c.endsAt) return 'Always';
  if (!c.endsAt) return `From ${dayMonth(c.startsAt)}`;
  if (!c.startsAt) return `Until ${dayMonth(c.endsAt)}`;
  // Same month reads as "20 – 31 Oct" rather than repeating the month on both sides.
  const [, startMonth] = c.startsAt.split('-');
  const [, endMonth] = c.endsAt.split('-');
  const start = startMonth === endMonth ? Number(c.startsAt.split('-')[2]) : dayMonth(c.startsAt);
  return `${start} – ${dayMonth(c.endsAt)}`;
}

export const usedLabel = (c) => {
  if (c.usageLimit != null) return `${c.usedCount} / ${c.usageLimit}`;
  return c.usedCount ? String(c.usedCount) : '—';
};

export const discountFor = (c, subtotal) => (c.kind === 'amount'
  ? Math.min(c.amount, subtotal)
  : Math.round((subtotal * c.percent) / 100));

// Why this code cannot be used right now, or null when it can. The wording is what the shopper
// reads at checkout, so each case says what would make it work.
export function couponProblem(c, { subtotal, categories = [] }) {
  const status = couponStatus(c);
  if (status === 'Off' || status === 'Scheduled') return 'This coupon code is not valid.';
  if (status === 'Expired') return 'This coupon has expired.';
  if (c.minOrder > 0 && subtotal < c.minOrder) return `This coupon needs a minimum order of ${inr(c.minOrder)}.`;
  if (c.appliesTo && !categories.some((name) => name.toLowerCase() === c.appliesTo.toLowerCase())) {
    return `This coupon only applies to ${c.appliesTo}.`;
  }
  return null;
}
