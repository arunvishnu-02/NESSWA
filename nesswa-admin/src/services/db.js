import { useEffect, useReducer } from 'react';
import { supabase } from '../supabase';

// These two live in data/ because the server uses them as well.
export { rowToProduct } from '../data/products';
export { rowToCoupon } from '../data/coupons';

// Shared data-access layer over Supabase.
//
// Tables keep real columns for whatever is queried or used by a row-level security policy and a
// `data` jsonb column for the rest of the document (see supabase/schema.sql). The row<->object
// mappers below are the only place that split is spelled out.

// ---------------------------------------------------------------- live queries

// Tells every open list that a table changed. Supabase's live updates do this as well; this keeps
// the page right after the admin's own change even when the live connection has dropped.
export const changed = (table) => window.dispatchEvent(new CustomEvent('nesswa:changed', { detail: table }));

// One shared copy of each table, however many parts of the page use it. Before this, every hook
// fetched its own copy (the dashboard home asked for the products five times and the settings four),
// and each fetch is a round trip to Supabase. Now:
//   - a table is fetched once and every hook reads that copy, so moving between pages is instant;
//   - one live connection per table, opened when the first part of the page needs it;
//   - prefetchRows() can start a fetch early, in parallel with other work.
const tables = new Map();   // key -> { table, o, state, subs, promise, again, channel }

const keyOf = (table, { order, column = 'created_at', ascending = false } = {}) => `${table}|${order === false ? '-' : column}|${ascending ? 'asc' : 'desc'}`;

function entryFor(table, o = {}) {
  const key = keyOf(table, o);
  if (!tables.has(key)) {
    tables.set(key, {
      table, o: { order: o.order, column: o.column ?? 'created_at', ascending: o.ascending ?? false },
      state: { rows: [], loading: true, error: null }, subs: new Set(), promise: null, again: false, channel: null,
    });
  }
  return tables.get(key);
}

const publish = (e) => e.subs.forEach((fn) => fn());

// Fetches the table. A request that arrives while one is already on its way asks for one more
// round afterwards, so a change made a moment ago is never missed.
function load(e) {
  if (e.promise) { e.again = true; return e.promise; }
  e.promise = (async () => {
    let query = supabase.from(e.table).select('*');
    if (e.o.order !== false) query = query.order(e.o.column, { ascending: e.o.ascending });
    const { data, error } = await query;
    e.state = error ? { ...e.state, error, loading: false } : { rows: data ?? [], loading: false, error: null };
    if (!error) e.loadedAt = Date.now();
    publish(e);
  })().finally(() => {
    e.promise = null;
    if (e.again) { e.again = false; load(e); }
  });
  return e.promise;
}

const isFresh = (e) => e.loadedAt && Date.now() - e.loadedAt < 5000;

function subscribe(e, fn) {
  e.subs.add(fn);
  if (e.subs.size === 1) {
    e.channel = supabase
      .channel(`live:${e.table}:${Math.random().toString(36).slice(2)}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: e.table }, () => load(e))
      .subscribe();
    // The copy on screen is shown at once; this refreshes it, unless a fetch is already on its way or
    // has only just finished (for example the one started early by prefetchRows).
    if (!e.promise && !isFresh(e)) load(e);
  }
  return () => {
    e.subs.delete(fn);
    if (e.subs.size === 0 && e.channel) { supabase.removeChannel(e.channel); e.channel = null; }
  };
}

// Reloads whatever is on screen: after the admin's own change, and when the tab is shown again
// (to catch up on orders that arrived from the website meanwhile).
if (typeof window !== 'undefined') {
  window.addEventListener('nesswa:changed', (ev) => tables.forEach((e) => { if (e.table === ev.detail && e.subs.size) load(e); }));
  window.addEventListener('focus', () => tables.forEach((e) => { if (e.subs.size) load(e); }));
}

// Starts fetching a table now, so it is already on its way (or here) when a page asks for it.
export const prefetchRows = (table, options) => {
  const e = entryFor(table, options);
  if (!e.promise && !isFresh(e)) load(e);
};

// The tables the dashboard's first screens need, with the same options their hooks use.
export function prefetchAdminData() {
  prefetchRows('orders', { column: 'created_at', ascending: false });
  prefetchRows('products', { column: 'created_at', ascending: false });
  prefetchRows('settings', { order: false });
  prefetchRows('admins', { order: false });          // the "are you an admin" check, in parallel with the rest
}

// Fetches everything on screen again (pull down to refresh). Resolves when the new data is in.
export const reloadAll = () => Promise.all([...tables.values()].filter((e) => e.subs.size).map((e) => load(e)));

// Forgets every copy (when someone signs out), so the next person never sees the previous one's data.
export function clearRows() {
  tables.forEach((e) => { e.state = { rows: [], loading: true, error: null }; e.loadedAt = 0; publish(e); });
}

export function useLiveRows(table, { order, column = 'created_at', ascending = false, enabled = true } = {}) {
  const [, rerender] = useReducer((n) => n + 1, 0);
  const e = enabled ? entryFor(table, { order, column, ascending }) : null;
  useEffect(() => (e ? subscribe(e, rerender) : undefined), [e]);
  if (!e) return { rows: [], loading: false, error: null, reload: () => {} };
  return { ...e.state, reload: () => load(e) };
}

// ---------------------------------------------------------------- products

export function productToRow(product) {
  const { id, slug, active, category, bestSeller, createdAt, ...data } = product;
  return {
    id,
    slug,
    active: active !== false,
    category: category ?? null,
    best_seller: Boolean(bestSeller),
    data,
  };
}

export async function saveProduct(product) {
  await supabase.from('products').upsert(productToRow(product)).throwOnError();
  changed('products');
}
export async function deleteProduct(id) {
  await supabase.from('products').delete().eq('id', id).throwOnError();
  changed('products');
}
export async function setProductActive(id, active) {
  await supabase.from('products').update({ active }).eq('id', id).throwOnError();
  changed('products');
}

// Variant stock lives inside the jsonb document, so a restock reads the row, patches `variants`
// (or `stock` for single products) and writes the document back.
export async function saveProductData(id, patch) {
  const { data: row, error } = await supabase.from('products').select('data').eq('id', id).single();
  if (error) throw error;
  await supabase.from('products').update({ data: { ...row.data, ...patch } }).eq('id', id).throwOnError();
  changed('products');
}

// ---------------------------------------------------------------- orders

export const rowToOrder = (row) => ({
  ...row.data,
  id: row.id,
  mobile: row.mobile,
  uid: row.uid,
  status: row.status,
  total: Number(row.total) || 0,
  createdAt: row.created_at,
});

export function orderToRow(order, docId) {
  const { id, mobile, uid, status, total, createdAt, ...data } = order;
  return { doc_id: docId, id, mobile, uid: uid ?? null, status, total, data };
}

// ---------------------------------------------------------------- coupons

const blankToNull = (v) => (v === '' || v == null ? null : v);

export const couponToRow = (c) => ({
  code: c.code,
  kind: c.kind,
  percent: c.kind === 'percent' ? Number(c.percent) : null,
  amount: c.kind === 'amount' ? Number(c.amount) : null,
  min_order: Number(c.minOrder) || 0,
  starts_at: blankToNull(c.startsAt),
  ends_at: blankToNull(c.endsAt),
  applies_to: blankToNull(c.appliesTo),
  usage_limit: blankToNull(c.usageLimit) == null ? null : Number(c.usageLimit),
  active: c.active !== false,
  auto_schedule: c.autoSchedule !== false,
});

// A database from before update 2 has no auto_schedule column. Automatic coupons (the normal case)
// still save without it; switching one to manual needs the update first, and says so.
const NEEDS_SCHEDULE_UPDATE = 'The database needs the coupon scheduling update. In Supabase, open SQL Editor and run the file nesswa-admin/supabase/update-2-coupon-schedule.sql once, then try again.';
export async function saveCoupon(coupon) {
  const row = couponToRow(coupon);
  let { error } = await supabase.from('coupons').upsert(row);
  if (error && /auto_schedule/.test(error.message || '')) {
    if (coupon.autoSchedule === false) throw new Error(NEEDS_SCHEDULE_UPDATE);
    const { auto_schedule: _skip, ...plain } = row;
    ({ error } = await supabase.from('coupons').upsert(plain));
  }
  if (error) throw error;
  changed('coupons');
}
export async function setCouponSchedule(code, autoSchedule) {
  const { error } = await supabase.from('coupons').update({ auto_schedule: autoSchedule }).eq('code', code);
  if (error) throw new Error(/auto_schedule/.test(error.message || '') ? NEEDS_SCHEDULE_UPDATE : error.message);
  changed('coupons');
}
export async function deleteCoupon(code) {
  await supabase.from('coupons').delete().eq('code', code).throwOnError();
  changed('coupons');
}
export async function setCouponActive(code, active) {
  await supabase.from('coupons').update({ active }).eq('code', code).throwOnError();
  changed('coupons');
}

// ---------------------------------------------------------------- customer notes

// Keyed by the last 10 digits of the mobile number, which is how a customer is identified across
// their orders whether or not they ever made an account. Admin-only (see supabase/schema.sql).
export const noteKey = (mobile) => String(mobile ?? '').replace(/\D/g, '').slice(-10);

export async function saveCustomerNote(mobile, note) {
  const key = noteKey(mobile);
  if (!key) return;
  await supabase.from('customer_notes').upsert({ mobile: key, note, updated_at: new Date().toISOString() }).throwOnError();
  changed('customer_notes');
}

// Staff-edited phone and address for a customer (see supabase/customer-contacts.sql). Keyed by the
// customer's original mobile so their orders and guest order lookup stay untouched.
export async function saveCustomerContact(mobile, { phone, address }) {
  const key = noteKey(mobile);
  if (!key) return;
  await supabase.from('customer_contacts').upsert({ mobile: key, phone, address, updated_at: new Date().toISOString() }).throwOnError();
  changed('customer_contacts');
}

// ---------------------------------------------------------------- settings

export const SETTINGS_KEY = 'store';

export async function saveStoreSettings(patch) {
  const { data: row } = await supabase.from('settings').select('value').eq('key', SETTINGS_KEY).maybeSingle();
  const value = { ...(row?.value ?? {}), ...patch };
  await supabase.from('settings').upsert({ key: SETTINGS_KEY, value }).throwOnError();
  changed('settings');
}
