import { useCallback, useEffect, useRef, useState } from 'react';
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

// Fetches a table and re-fetches whenever Postgres reports a change on it. Replaces the
// Firestore onSnapshot listeners the app used to be built on — same "it just stays fresh"
// behaviour, one round trip per change instead of a persistent document stream.
export function useLiveRows(table, { order, column = 'created_at', ascending = false, enabled = true } = {}) {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const mounted = useRef(true);

  const load = useCallback(async () => {
    let query = supabase.from(table).select('*');
    if (order !== false) query = query.order(column, { ascending });
    const { data, error: err } = await query;
    if (!mounted.current) return;
    if (err) setError(err);
    else { setRows(data ?? []); setError(null); }
    setLoading(false);
  }, [table, order, column, ascending]);

  useEffect(() => {
    mounted.current = true;
    if (!enabled) { setLoading(false); return undefined; }
    load();
    const channel = supabase
      .channel(`live:${table}:${Math.random().toString(36).slice(2)}`)
      .on('postgres_changes', { event: '*', schema: 'public', table }, load)
      .subscribe();
    const onChanged = (e) => { if (e.detail === table) load(); };
    // Back on the tab after a while: catch up on anything missed (new orders from the website).
    const onFocus = () => load();
    window.addEventListener('nesswa:changed', onChanged);
    window.addEventListener('focus', onFocus);
    return () => {
      mounted.current = false;
      supabase.removeChannel(channel);
      window.removeEventListener('nesswa:changed', onChanged);
      window.removeEventListener('focus', onFocus);
    };
  }, [table, enabled, load]);

  return { rows, loading, error, reload: load };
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
