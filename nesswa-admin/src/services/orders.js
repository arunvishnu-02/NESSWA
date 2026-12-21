import { supabase } from '../supabase';
import { AWAITING_PAYMENT, STATUSES, STEPS, isPickup, readShipping } from '../data/orderStatus';
import { changed, rowToOrder } from './db';
import { moveTo } from '../admin/orderSteps';

// Row key is `${orderId}_${mobileDigits}`, the same key the shop's "track my order" lookup uses.
// The NESSWA website places orders through the place_web_order() database function
// (supabase/nesswa-setup.sql); this file is only what the dashboard needs.
const digitsOf = (v) => String(v).replace(/\D/g, '').slice(-10);
const cleanId = (id) => id.trim().replace(/^#/, '').toUpperCase();
const docId = (id, mobile) => `${cleanId(id)}_${digitsOf(mobile)}`;

export const isCod = (order) => order.paymentKind === 'cod';
export const formatMobile = (m) => `+91 ${m.slice(0, 5)} ${m.slice(5)}`;
export const firstName = (o) => (o.customerName ?? o.address.split(',')[0]).trim().split(' ')[0];
// Address strings end in "..., <city>, <state> <pin>".
export const cityOf = (o) => o.address.split(',').slice(-2, -1)[0]?.trim() ?? '';

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const formatPlacedAt = (d) => {
  const h = d.getHours() % 12 || 12;
  const m = String(d.getMinutes()).padStart(2, '0');
  return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}, ${h}:${m} ${d.getHours() < 12 ? 'AM' : 'PM'}`;
};
const shortDay = (d) => `${DAYS[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]}`;

// Online orders are saved before the customer pays, as "Awaiting payment". The website moves them
// on when Razorpay hands back a payment id. There is no server to ask Razorpay itself, so the
// dashboard shows that id and the shop checks it in the Razorpay dashboard before packing.
export const paymentText = (order) => {
  if (isCod(order)) return 'Pay on delivery';
  if (order.unpaid) return order.status === AWAITING_PAYMENT ? 'Payment pending' : 'Not paid';
  return `Paid via ${order.method}`;
};

// Order id + mobile is the lookup key.
export async function lookupOrder(id, mobile) {
  const { data, error } = await supabase.rpc('lookup_order', { p_id: id, p_mobile: mobile });
  if (error || !data?.length) return null;
  return rowToOrder(data[0]);
}

const SHORT_DATE = () => {
  const d = new Date();
  return `${shortDay(d)}, ${formatPlacedAt(d).split(', ')[1]}`;
};

// Moves an order to a step and saves the tracking details with it. Row-level security only lets an
// admin do this. The update only lands if nobody changed the order in the meantime, and the
// database trigger puts stock back when an order is cancelled. NESSWA sends no status emails:
// `email: 'whatsapp'` tells the page to point the admin at the WhatsApp panel instead.
export async function adminSetOrderStatus(order, status, shipping) {
  if (!STATUSES.includes(status)) throw new Error('Unknown status.');
  const id = docId(order.id, order.mobile);
  const { data: row, error: readError } = await supabase.from('orders').select('*').eq('doc_id', id).maybeSingle();
  if (readError) throw readError;
  if (!row) throw new Error('Order not found.');
  if (row.status === AWAITING_PAYMENT && status !== 'Cancelled') {
    throw new Error('This order is not paid yet. Check the payment in Razorpay first, then mark it paid.');
  }

  let details = null;
  if (status === 'Shipped' && !isPickup(row.data)) {
    const read = readShipping(shipping ?? row.data);
    if (read.error) throw new Error(read.error);
    details = read.value;
  }
  // Shipped again is how a wrong tracking ID is corrected; any other repeat is a double click.
  if (status === row.status && !(details && shipping)) throw new Error('This order is already at that step. Refresh the page.');

  const { data: saved, error } = await supabase.from('orders')
    .update({ status, data: moveTo(status, row.data, details) })
    .eq('doc_id', row.doc_id).eq('status', row.status).select('*');
  if (error) {
    if (/OUT_OF_STOCK/.test(error.message)) throw new Error('There is not enough stock left to bring this order back. Add stock first.');
    throw error;
  }
  if (!saved?.length) throw new Error('Someone else just changed this order. Refresh the page.');

  changed('orders');
  if (status === 'Cancelled' || row.status === 'Cancelled') changed('products'); // stock moved
  const forward = status === 'Cancelled' || (STEPS.indexOf(status) >= 1 && STEPS.indexOf(status) >= STEPS.indexOf(row.status));
  return { order: rowToOrder(saved[0]), email: forward ? 'whatsapp' : 'none' };
}

// The shop has checked Razorpay and the money is there: an "Awaiting payment" order becomes a
// normal new order.
export async function adminMarkPaid(order) {
  const id = docId(order.id, order.mobile);
  const { data: row, error: readError } = await supabase.from('orders').select('*').eq('doc_id', id).maybeSingle();
  if (readError) throw readError;
  if (!row) throw new Error('Order not found.');
  if (!row.data.unpaid) throw new Error('This order is already marked paid.');
  const { unpaid, ...rest } = row.data;
  const paidAt = new Date().toISOString();
  const timeline = (rest.timeline ?? []).map((t, i) => (i === 1
    ? { label: 'Payment received', detail: `${rest.method} · ${SHORT_DATE()}`, done: true }
    : t));
  const status = row.status === AWAITING_PAYMENT ? 'Processing' : row.status;
  const { data: saved, error } = await supabase.from('orders')
    .update({ status, data: { ...rest, paidAt, paymentChecked: true, timeline } })
    .eq('doc_id', row.doc_id).eq('status', row.status).select('*');
  if (error) {
    if (/OUT_OF_STOCK/.test(error.message)) throw new Error('This order was cancelled and its stock has been sold since. Add stock first.');
    throw error;
  }
  if (!saved?.length) throw new Error('Someone else just changed this order. Refresh the page.');
  changed('orders');
  return { order: rowToOrder(saved[0]), email: 'whatsapp' };
}

// ---------------------------------------------------------------- exchanges / replacements
//
// Recorded on the order it belongs to, inside the same `data` document the order already carries.
// For NESSWA this is mostly a replacement for a pack that arrived damaged.

export const EXCHANGE_REASONS = ['Damaged pack', 'Wrong item', 'Wrong pack size', 'Other'];

export const EXCHANGE_METHODS = { store: 'No return needed', courier: 'Customer sends it back' };

// How much of the replacement window is left. Counts from delivery when we know it, otherwise
// from when the order was placed.
export function exchangeWindow(order, exchangeDays = 2) {
  const from = new Date(order.deliveredAt ?? order.createdAt);
  const until = new Date(from.getTime() + exchangeDays * 86400000);
  const elapsed = Math.floor((Date.now() - from.getTime()) / 86400000);
  return {
    from,
    until,
    knownDelivery: Boolean(order.deliveredAt),
    day: Math.min(Math.max(elapsed + 1, 1), exchangeDays),
    totalDays: exchangeDays,
    open: Date.now() <= until.getTime(),
  };
}

export async function startExchange(order, exchange) {
  const id = docId(order.id, order.mobile);
  const { data: row, error } = await supabase.from('orders').select('data').eq('doc_id', id).single();
  if (error) throw error;
  const record = { ...exchange, startedAt: new Date().toISOString(), startedOn: SHORT_DATE() };
  const timeline = [
    ...(order.timeline ?? []).map((t) => ({ ...t, current: false })),
    { label: 'Replacement started', detail: `${record.reason} · ${SHORT_DATE()}`, done: true, current: true },
  ];
  await supabase
    .from('orders')
    .update({ data: { ...row.data, exchange: record, timeline } })
    .eq('doc_id', id)
    .throwOnError();
  changed('orders');
  return record;
}
