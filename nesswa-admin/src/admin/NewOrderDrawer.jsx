import { useEffect, useMemo, useState } from 'react';
import { supabase } from '../supabase';
import useAdminProducts from './useAdminProducts';
import useStoreSettings from './useStoreSettings';
import useOverlayLock from './useOverlayLock';
import useClosing from './useClosing';
import { changed, useLiveRows } from '../services/db';
import { inr, variantLabel, variantPrice } from '../data/products';
import { couponProblem, discountFor, rowToCoupon } from '../data/coupons';
import { deliveryQuote } from '../data/delivery';
import { PlusIcon, XIcon } from './AdminIcons';
import Select from './Select';
import { digitsOnly, emailError, nameError, phoneError } from './formBits';
import ui from '../styles/ui.module.css';
import styles from './admin.module.css';

// "New order" for orders taken by phone, WhatsApp or at the shop. It is saved through the same
// place_web_order() database function the website uses, so the order number, prices, stock and
// coupon rules are exactly the website's. The summary below works the price out the same way;
// the database checks it again and refuses if they differ.

const STATES = ['Tamil Nadu', 'Puducherry', 'Kerala', 'Karnataka', 'Andhra Pradesh', 'Telangana', 'Andaman and Nicobar Islands',
  'Arunachal Pradesh', 'Assam', 'Bihar', 'Chandigarh', 'Chhattisgarh', 'Dadra and Nagar Haveli and Daman and Diu', 'Delhi', 'Goa',
  'Gujarat', 'Haryana', 'Himachal Pradesh', 'Jammu and Kashmir', 'Jharkhand', 'Ladakh', 'Lakshadweep', 'Madhya Pradesh',
  'Maharashtra', 'Manipur', 'Meghalaya', 'Mizoram', 'Nagaland', 'Odisha', 'Punjab', 'Rajasthan', 'Sikkim', 'Tripura',
  'Uttar Pradesh', 'Uttarakhand', 'West Bengal'];

const PAYMENTS = [
  ['cod', 'Cash on delivery', 'Collect when it arrives'],
  ['UPI', 'Paid · UPI', 'GPay, PhonePe, Paytm…'],
  ['Cash', 'Paid · Cash', 'Paid at the shop'],
  ['Bank transfer', 'Paid · Bank', 'NEFT / IMPS'],
];
const SOURCES = [['phone', 'Phone call'], ['whatsapp', 'WhatsApp'], ['walk-in', 'Walk-in'], ['instagram', 'Instagram'], ['other', 'Other']];

const digits = (v) => String(v ?? '').replace(/\D/g, '');
let lineSeq = 0;
const newLine = () => ({ key: ++lineSeq, productId: '', variant: '', qty: 1 });

// The pack sizes a product can be ordered in, with price and stock, in the shape the form uses.
function choicesFor(product) {
  if (!product) return [];
  if (product.productType === 'single') {
    return [{ id: 'single', options: {}, label: product.packSize || 'Standard', price: Number(product.price) || 0, stock: Number(product.stock?.Stock) || 0 }];
  }
  return (product.variants ?? []).filter((v) => v.show !== false).map((v, i) => ({
    id: String(i), options: v.options, label: variantLabel(product, v.options) || 'Standard', price: variantPrice(product, v.options), stock: Number(v.stock) || 0,
  })).filter((c) => c.price > 0);
}

// The database is still on the version from before this panel existed: it does not know paid or
// pickup orders and wants an email. Say so, instead of blaming a field that is filled in correctly.
const NEEDS_UPDATE = 'The database needs the New order update. In Supabase, open SQL Editor and run the file nesswa-admin/supabase/update-1-new-order.sql once, then try again.';
function outdated(m, p) {
  return (/NO_PAYMENT/.test(m) && p.payment === 'paid')
    || (/BAD_FORM:email/.test(m) && !p.form.email)
    || (/BAD_FORM:(address|pin|state)/.test(m) && p.delivery === 'pickup');
}

// What the database's refusals mean, in the shop's words.
function problemText(message, p) {
  const m = String(message || '');
  if (p && outdated(m, p)) return NEEDS_UPDATE;
  let x;
  if ((x = /OUT_OF_STOCK:(\d+):(.*)/.exec(m))) return +x[1] ? `Only ${x[1]} left of ${x[2]}. Lower the quantity or add stock in Inventory.` : `${x[2]} is out of stock. Add stock in Inventory first.`;
  if ((x = /GONE:(.*)/.exec(m))) return `${x[1]} is switched off or that pack size was removed. Choose again.`;
  if ((x = /TOTAL_CHANGED:([\d.]+)/.exec(m))) return `A price or the shipping charge just changed: the total is now ${inr(+x[1])}. Check the summary and create the order again.`;
  if ((x = /COUPON:min:([\d.]+)/.exec(m))) return `This coupon needs a minimum order of ${inr(+x[1])}.`;
  if ((x = /COUPON:only:(.*)/.exec(m))) return `This coupon only applies to ${x[1]}.`;
  if (/COUPON:customer/.test(m)) return 'This customer has already used this coupon the most times allowed.';
  if (/COUPON:expired/.test(m)) return 'This coupon has expired.';
  if (/COUPON/.test(m)) return 'This coupon code is not valid.';
  if ((x = /BAD_FORM:(\w+)/.exec(m))) return { name: 'Enter the customer’s name.', phone: 'Enter a valid 10-digit mobile number.', email: 'Enter a valid email, or leave it empty.', address: 'Enter the address and city.', pin: 'Enter a 6-digit PIN code.', state: 'Choose the state.' }[x[1]] || 'Check the customer details.';
  if (/BAD_CART/.test(m)) return 'Check the items and quantities.';
  if (/NO_PAYMENT/.test(m)) return 'Choose how the customer is paying.';
  return m || 'Could not create the order. Try again.';
}

function Section({ title, children }) {
  return (
    <section className={styles.noSection}>
      <h4>{title}</h4>
      {children}
    </section>
  );
}

function Field({ label, required, error, children }) {
  return (
    <label className={ui.field}>
      <span className={ui.label}>{label}{required && <span className={styles.req} aria-hidden="true"> *</span>}</span>
      {children}
      {error && <span className={styles.fieldErr} role="alert">{error}</span>}
    </label>
  );
}

export default function NewOrderDrawer({ onClose: closeNow, onCreated }) {
  useOverlayLock();
  const [closing, onClose] = useClosing(closeNow);
  const { products: allProducts, loading: productsLoading } = useAdminProducts();
  const { settings } = useStoreSettings();
  const { rows: couponRows } = useLiveRows('coupons', { order: false });

  const [form, setForm] = useState({ name: '', phone: '', email: '', line1: '', line2: '', city: '', pin: '', state: 'Tamil Nadu' });
  const [delivery, setDelivery] = useState('home');
  const [pay, setPay] = useState('cod');
  const [source, setSource] = useState('phone');
  const [coupon, setCoupon] = useState('');
  const [note, setNote] = useState('');
  const [lines, setLines] = useState(() => [newLine()]);
  const [tried, setTried] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape' && !saving) onClose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose, saving]);

  const products = useMemo(() => allProducts.filter((p) => p.active !== false)
    .sort((a, b) => (a.categories[0] ?? '').localeCompare(b.categories[0] ?? '') || a.name.localeCompare(b.name)), [allProducts]);
  const byCategory = useMemo(() => {
    const groups = new Map();
    for (const p of products) {
      const c = p.categories[0] || 'Other';
      groups.set(c, [...(groups.get(c) ?? []), p]);
    }
    return [...groups];
  }, [products]);

  const set = (key) => (e) => { setForm((f) => ({ ...f, [key]: e.target.value })); setError(''); };
  const setLine = (key, patch) => { setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l))); setError(''); };

  // ---- the order as it stands, priced the way the database will price it
  const priced = useMemo(() => lines.map((l) => {
    const product = products.find((p) => p.id === l.productId);
    const choices = choicesFor(product);
    const choice = choices.find((c) => c.id === l.variant) ?? (choices.length === 1 ? choices[0] : null);
    const qty = Math.max(0, Math.floor(Number(l.qty) || 0));
    return { ...l, product, choices, choice, qty, total: choice ? choice.price * qty : 0 };
  }), [lines, products]);
  const ready = priced.filter((l) => l.product && l.choice && l.qty > 0);
  const subtotal = ready.reduce((n, l) => n + l.total, 0);

  const code = coupon.trim().toUpperCase();
  const couponRow = code ? couponRows.map(rowToCoupon).find((c) => c.code === code) : null;
  let discount = 0;
  let couponNote = '';
  if (code) {
    if (!couponRow) couponNote = 'No coupon with this code.';
    else {
      const categories = [...new Set(ready.flatMap((l) => l.product.categories))];
      couponNote = couponProblem(couponRow, { subtotal, categories }) ?? '';
      if (!couponNote) {
        const inCoupon = (l) => !couponRow.appliesTo || l.product.categories.some((n) => n.toLowerCase() === couponRow.appliesTo.toLowerCase());
        discount = discountFor(couponRow, ready.filter(inCoupon).reduce((n, l) => n + l.total, 0));
      }
    }
  }
  const goods = subtotal - discount;
  const fee = delivery === 'pickup' || !settings ? 0 : deliveryQuote(settings, { state: form.state, subtotal: goods }).fee;
  const codFee = pay === 'cod' ? Number(settings?.payments?.codFee) || 0 : 0;
  const total = goods + fee + codFee;

  // ---- what is missing
  const mobile = digits(form.phone).slice(-10);
  const errors = {
    name: nameError(form.name, { label: 'the customer’s name' }),
    phone: phoneError(mobile),
    email: emailError(form.email, { required: false }),
    line1: delivery === 'home' && !form.line1.trim() ? 'Enter the house / street.' : '',
    city: delivery === 'home' && !form.city.trim() ? 'Enter the city or town.' : '',
    pin: delivery === 'home' && !/^[1-9]\d{5}$/.test(form.pin.trim()) ? 'Enter a 6-digit PIN code.' : '',
    state: delivery === 'home' && !form.state ? 'Choose the state.' : '',
    items: ready.length === 0 ? 'Add at least one product.' : '',
    coupon: couponNote,
  };
  const lineError = (l) => {
    if (!l.productId) return tried && lines.length === 1 ? 'Choose a product.' : '';
    if (!l.choice) return 'Choose the pack size.';
    if (l.qty < 1) return 'Quantity must be at least 1.';
    if (l.qty > l.choice.stock) return l.choice.stock ? `Only ${l.choice.stock} in stock.` : 'Out of stock. Add stock in Inventory first.';
    return '';
  };
  const blocking = Object.values(errors).some(Boolean) || priced.some((l) => l.productId && lineError(l));
  const show = (key) => (tried ? errors[key] : '');

  const submit = async (e) => {
    e.preventDefault();
    setTried(true);
    if (blocking) {
      requestAnimationFrame(() => document.querySelector('[data-new-order] [role="alert"]')?.scrollIntoView({ behavior: 'smooth', block: 'center' }));
      return;
    }
    setSaving(true);
    setError('');
    const p = {
      items: ready.map((l) => ({ productId: l.product.id, options: l.choice.options, qty: l.qty, name: l.product.name })),
      form: delivery === 'pickup'
        ? { name: form.name.trim(), phone: mobile, email: form.email.trim() }
        : { ...form, name: form.name.trim(), phone: mobile, email: form.email.trim() },
      payment: pay === 'cod' ? 'cod' : 'paid',
      method: pay === 'cod' ? null : pay,
      delivery,
      source,
      coupon: code || null,
      note: note.trim(),
      expectedTotal: total,
    };
    const { data, error: err } = await supabase.rpc('place_web_order', { p });
    if (err) {
      setSaving(false);
      setError(problemText(err.message, p));
      if (/TOTAL_CHANGED|OUT_OF_STOCK|GONE/.test(err.message)) changed('products');
      return;
    }
    changed('orders');
    changed('products');
    onClose(() => (onCreated ? onCreated(data) : closeNow()));
  };

  return (
    <div className={`${styles.drawerScrim} ${closing ? styles.drawerScrimOut : ''}`} onClick={() => !saving && onClose()}>
      <aside className={`${styles.drawer} ${styles.drawerWide} ${closing ? styles.drawerOut : ''}`} onClick={(e) => e.stopPropagation()}
        role="dialog" aria-modal="true" aria-label="New order" data-new-order>
        <form className={styles.sideCard} onSubmit={submit} noValidate>
          <div className={styles.modalHead} style={{ marginBottom: 0 }}>
            <div>
              <h3 className={styles.sideCardTitle}>New order</h3>
              <p className={styles.sideNote}>For orders taken by phone, WhatsApp or at the shop.</p>
            </div>
            <button type="button" className={styles.iconAction} aria-label="Close" onClick={() => onClose()} disabled={saving}><XIcon width={16} height={16} /></button>
          </div>

          <Section title="Customer">
            <Field label="Full name" required error={show('name')}>
              <input className={`${ui.input} ${show('name') ? styles.inputBad : ''}`} data-only="name" maxLength={60} value={form.name} onChange={set('name')} autoComplete="off" autoFocus />
            </Field>
            <div className={styles.fieldRow}>
              <Field label="Mobile number" required error={show('phone')}>
                <div className={`${styles.prefixInput} ${show('phone') ? styles.inputBad : ''}`}>
                  <b>+91</b>
                  <input type="tel" inputMode="numeric" data-only="phone" maxLength={20} value={form.phone} onChange={(e) => { setForm((f) => ({ ...f, phone: digitsOnly(e.target.value, 10) })); setError(''); }} placeholder="98765 43210" aria-label="Mobile number" />
                </div>
              </Field>
              <Field label="Email (optional)" error={show('email')}>
                <input className={`${ui.input} ${show('email') ? styles.inputBad : ''}`} type="email" data-only="email" maxLength={100} value={form.email} onChange={set('email')} />
              </Field>
            </div>
          </Section>

          <Section title="Delivery">
            <div className={styles.segment}>
              {[['home', 'Home delivery'], ['pickup', 'Pickup at the shop']].map(([value, label]) => (
                <button key={value} type="button" className={`${styles.segmentBtn} ${delivery === value ? styles.segmentOn : ''}`} onClick={() => setDelivery(value)}>{label}</button>
              ))}
            </div>
            {delivery === 'home' ? (
              <>
                <Field label="House / flat, street" required error={show('line1')}>
                  <input className={`${ui.input} ${show('line1') ? styles.inputBad : ''}`} maxLength={150} value={form.line1} onChange={set('line1')} />
                </Field>
                <Field label="Area, landmark">
                  <input className={ui.input} maxLength={100} value={form.line2} onChange={set('line2')} />
                </Field>
                <div className={styles.fieldRow}>
                  <Field label="City / town" required error={show('city')}>
                    <input className={`${ui.input} ${show('city') ? styles.inputBad : ''}`} data-only="name" maxLength={50} value={form.city} onChange={set('city')} />
                  </Field>
                  <Field label="PIN code" required error={show('pin')}>
                    <input className={`${ui.input} ${show('pin') ? styles.inputBad : ''}`} inputMode="numeric" data-only="digits" maxLength={6} value={form.pin} onChange={(e) => { setForm((f) => ({ ...f, pin: digitsOnly(e.target.value, 6) })); setError(''); }} />
                  </Field>
                </div>
                <Field label="State" required error={show('state')}>
                  <Select value={form.state} ariaLabel="State" invalid={Boolean(show('state'))}
                    onChange={(state) => { setForm((f) => ({ ...f, state })); setError(''); }}
                    options={STATES.map((st) => ({ value: st, label: st }))} />
                </Field>
              </>
            ) : (
              <p className={styles.sideNote}>No shipping charge. The order shows as “Ready to collect” and then “Collected”.</p>
            )}
          </Section>

          <Section title="Items">
            {productsLoading && <p className={styles.sideNote}>Loading products…</p>}
            {priced.map((l, i) => {
              const problem = lineError(l);
              return (
                <div key={l.key} className={`${styles.noLine} ${problem ? styles.invalidBox : ''}`}>
                  <Select value={l.productId} ariaLabel={`Product ${i + 1}`} placeholder="Choose a product…" invalid={Boolean(problem) && !l.productId}
                    onChange={(productId) => setLine(l.key, { productId, variant: '' })}
                    options={byCategory.flatMap(([cat, list]) => list.map((p) => ({ value: p.id, label: p.name, group: cat })))} />
                  <div className={styles.noLineRow}>
                    <Select value={l.choice?.id ?? ''} ariaLabel={`Pack size ${i + 1}`} placeholder="Pack size…" disabled={!l.product}
                      invalid={Boolean(problem) && Boolean(l.product) && !l.choice}
                      onChange={(variant) => setLine(l.key, { variant })}
                      options={l.choices.map((c) => ({ value: c.id, label: `${c.label} · ${inr(c.price)}`, hint: c.stock ? `${c.stock} left` : 'out of stock', disabled: !c.stock }))} />
                    <input className={`${ui.input} ${problem && l.choice ? styles.inputBad : ''}`} type="number" inputMode="numeric" min="1" max={l.choice?.stock || undefined} value={l.qty} aria-label={`Quantity ${i + 1}`}
                      onChange={(e) => setLine(l.key, { qty: e.target.value })} />
                    <strong className={styles.noLineTotal}>{inr(l.total)}</strong>
                    <button type="button" className={styles.iconAction} aria-label={`Remove item ${i + 1}`} disabled={lines.length === 1}
                      onClick={() => setLines((ls) => ls.filter((x) => x.key !== l.key))}><XIcon width={14} height={14} /></button>
                  </div>
                  {problem && <span className={styles.fieldErr} role="alert">{problem}</span>}
                </div>
              );
            })}
            {show('items') && !priced.some((l) => l.productId) && <span className={styles.fieldErr} role="alert">{errors.items}</span>}
            <button type="button" className={ui.btnOutline} onClick={() => setLines((ls) => [...ls, newLine()])}>
              <PlusIcon width={14} height={14} />Add another item
            </button>
          </Section>

          <Section title="Payment">
            <div className={styles.noChoiceGrid}>
              {PAYMENTS.map(([value, label, sub]) => (
                <button key={value} type="button" className={`${styles.methodCard} ${pay === value ? styles.methodCardOn : ''}`} onClick={() => setPay(value)} aria-pressed={pay === value}>
                  <strong>{label}</strong><small>{sub}</small>
                </button>
              ))}
            </div>
            {pay !== 'cod' && <p className={styles.sideNote}>Only choose a “Paid” option once the money is with you. The order goes straight to New.</p>}
          </Section>

          <Section title="Order came from">
            <div className={styles.chipRow}>
              {SOURCES.map(([value, label]) => (
                <button key={value} type="button" className={`${styles.reasonChip} ${source === value ? styles.reasonChipOn : ''}`} onClick={() => setSource(value)}>{label}</button>
              ))}
            </div>
            <div className={styles.fieldRow}>
              <Field label="Coupon code (optional)" error={code ? errors.coupon : ''}>
                <input className={`${ui.input} ${code && errors.coupon ? styles.inputBad : ''}`} data-only="code" maxLength={20} value={coupon} onChange={(e) => { setCoupon(e.target.value.toUpperCase()); setError(''); }} placeholder="e.g. NESSWA10" />
              </Field>
            </div>
            <Field label="Note (optional)">
              <textarea className={ui.input} rows={2} maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Anything to remember about this order" />
            </Field>
          </Section>

          <div className={styles.exchangeSummary}>
            <div><span>Subtotal</span><strong>{inr(subtotal)}</strong></div>
            {discount > 0 && <div><span>Discount ({code})</span><strong>−{inr(discount)}</strong></div>}
            <div><span>Shipping</span><strong>{delivery === 'pickup' ? 'Pickup' : fee ? inr(fee) : 'Free'}</strong></div>
            {codFee > 0 && <div><span>COD charge</span><strong>{inr(codFee)}</strong></div>}
            <div className={styles.noTotal}><span>Total</span><strong>{inr(total)}</strong></div>
          </div>

          {error && <p className={ui.error} role="alert">{error}</p>}

          <div className={styles.sideSplit}>
            <button type="button" className={ui.btnOutline} onClick={() => onClose()} disabled={saving}>Cancel</button>
            <button type="submit" className={ui.btnYellow} disabled={saving}>{saving ? 'Creating…' : `Create order · ${inr(total)}`}</button>
          </div>
        </form>
      </aside>
    </div>
  );
}
