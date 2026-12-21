// What each dashboard step changes on an order, and the progress list kept with it.
// Ported from AK's server/orderSteps.js: NESSWA has no server, so the dashboard writes the new
// status straight to Supabase (an admin may update orders, see supabase/nesswa-setup.sql).
import { STEPS, isPickup } from '../data/orderStatus';

const STAMPS = { Accepted: 'acceptedAt', Shipped: 'shippedAt', Delivered: 'deliveredAt' };
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const shortText = (value) => {
  const d = new Date(value);
  return `${d.getDate()} ${MONTHS[d.getMonth()]}, ${d.getHours() % 12 || 12}:${String(d.getMinutes()).padStart(2, '0')} ${d.getHours() < 12 ? 'AM' : 'PM'}`;
};
const join = (...parts) => parts.filter(Boolean).join(' · ');

// Rebuilt from the order each time, so going back a step or fixing a tracking ID leaves no stale lines.
export function timelineFor(status, data) {
  const pickup = isPickup(data);
  const cancelled = status === 'Cancelled';
  const reached = cancelled ? STEPS.findLastIndex((s) => data[STAMPS[s]]) : STEPS.indexOf(status);
  const rank = Math.max(reached, 0);
  const courier = pickup ? '' : join(data.courier, data.trackingId && `Tracking ID ${data.trackingId}`);

  const [placed, payment] = data.timeline ?? [];
  const head = [placed, payment && (data.paymentKind === 'cod' ? { ...payment, done: rank === 3 } : payment)].filter(Boolean);
  const steps = [
    { label: 'Order accepted', todo: 'We are checking your order' },
    { label: pickup ? 'Ready to collect' : 'Shipped', todo: rank >= 1 ? 'We are packing your order' : '', note: courier },
    { label: pickup ? 'Collected' : 'Delivered', todo: data.deliveryBy ? `Expected ${data.deliveryBy}` : '' },
  ].map(({ label, todo, note }, i) => {
    const at = data[STAMPS[STEPS[i + 1]]];
    if (rank > i) return { label, detail: join(at && shortText(at), note), done: true };
    return { label, detail: todo, ...(rank === i && STEPS.includes(status) && { current: true }) };
  });
  const exchange = (data.timeline ?? []).filter((t) => t.label === 'Replacement started');
  if (!cancelled) return [...head, ...steps, ...exchange];
  return [...head, ...steps.filter((s) => s.done), { label: 'Cancelled', detail: shortText(data.cancelledAt ?? Date.now()), current: true }];
}

// The order's new `data` after moving it to `status`.
export function moveTo(status, data, shipping) {
  const now = new Date().toISOString();
  const next = { ...data, ...(shipping ?? {}) };
  const rank = STEPS.indexOf(status);
  if (rank >= 0) {
    STEPS.forEach((step, i) => {
      if (!STAMPS[step]) return;
      if (i > rank) delete next[STAMPS[step]];
      else if (i === rank) next[STAMPS[step]] ??= now;
    });
    delete next.cancelledAt;
  }
  if (status === 'Cancelled') next.cancelledAt = now;
  next.timeline = timelineFor(status, next);
  return next;
}
