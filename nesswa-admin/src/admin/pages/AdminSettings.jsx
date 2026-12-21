import { useEffect, useState } from 'react';
import useStoreSettings from '../useStoreSettings';
import { TEMPLATES, messageTemplates } from '../../data/messages';
import { supabase } from '../../supabase';
import AdminPageHead from '../AdminPageHead';
import { CardIcon, ChatIcon, MailIcon, PhoneIcon, PinIcon, SaveIcon, StoreIcon } from '../AdminIcons';
import { STORE } from '../../config';
import { PhoneBox, Warn, badClass, digitsOnly, emailError, phoneError, textError } from '../formBits';
import ui from '../../styles/ui.module.css';
import styles from '../admin.module.css';

// Online payment on the website is one Razorpay window that offers UPI, cards and net banking.
const PAYMENT_ROWS = [
  ['online', 'Pay online (Razorpay)', 'UPI, Google Pay, PhonePe, cards and net banking'],
  ['cod', 'Cash on delivery', 'Customer pays when the order arrives'],
];

const GSTIN = /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
// "+91 99449 61230", the way the website shows a number.
const showPhone = (d) => (d.length === 10 ? `+91 ${d.slice(0, 5)} ${d.slice(5)}` : d);

function CardHead({ icon: Icon, title, sub, children }) {
  return (
    <div className={styles.cardHeadRow}>
      <span className={styles.cardIcon}><Icon width={18} height={18} /></span>
      <div>
        <h3>{title}</h3>
        <p className={styles.cardSub}>{sub}</p>
      </div>
      {children && <><span className={styles.tabsSpacer} />{children}</>}
    </div>
  );
}

function Toggle({ on, onChange, label }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label}
      className={`${styles.switch} ${on ? styles.switchOn : ''}`} onClick={() => onChange(!on)}>
      <i />
    </button>
  );
}

// One template: collapsed it shows the wording, Edit opens a textarea with its own Save/Cancel so
// a half-finished message is never committed.
function TemplateCard({ template, value, onSave }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value);

  const start = () => { setDraft(value); setEditing(true); };
  const commit = () => { onSave(draft); setEditing(false); };

  return (
    <div className={`${styles.templateCard} ${editing ? styles.templateEditing : ''}`}>
      <div className={styles.templateHead}>
        <strong>{template.label}</strong>
        <span className={styles.tabsSpacer} />
        {editing ? (
          <>
            <button type="button" className={styles.miniBtn} onClick={() => setEditing(false)}>Cancel</button>
            <button type="button" className={`${styles.miniBtn} ${styles.miniBtnOn}`} onClick={commit}>Save</button>
          </>
        ) : (
          <button type="button" className={styles.miniBtn} onClick={start}>Edit</button>
        )}
      </div>

      {editing ? (
        <>
          <textarea className={styles.templateInput} rows={3} value={draft} onChange={(e) => setDraft(e.target.value)} aria-label={`${template.label} message`} />
          <p className={styles.cardSub}>Editing · tap Save to keep the change, Cancel to go back</p>
        </>
      ) : (
        <p className={styles.templateText}>{value}</p>
      )}

      <p className={styles.placeholderRow}>
        <span>Placeholders:</span>
        {template.placeholders.map((p) => <code key={p}>{`{${p}}`}</code>)}
      </p>
    </div>
  );
}

// Every dashboard record in one Excel file, one sheet per table, made right here in the browser
// (NESSWA has no server to email a nightly copy). Product photos and passwords are not included.
const BACKUP_TABLES = ['orders', 'products', 'coupons', 'customer_notes', 'customer_contacts', 'settings'];
const cell = (v) => (v != null && typeof v === 'object' ? JSON.stringify(v) : v);

function BackupCard() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const download = async () => {
    setBusy(true);
    setError('');
    try {
      const XLSX = await import('xlsx');
      const book = XLSX.utils.book_new();
      for (const table of BACKUP_TABLES) {
        const { data, error: readError } = await supabase.from(table).select('*');
        if (readError) throw readError;
        const rows = (data ?? []).map((r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, cell(v)])));
        XLSX.utils.book_append_sheet(book, XLSX.utils.json_to_sheet(rows.length ? rows : [{ empty: 'no rows' }]), table.slice(0, 31));
      }
      const d = new Date();
      const stamp = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      XLSX.writeFile(book, `nesswa-backup-${stamp}.xlsx`);
    } catch (err) {
      setError(err.message || 'Could not make the backup.');
    }
    setBusy(false);
  };

  return (
    <div className={styles.reportCard}>
      <CardHead icon={SaveIcon} title="Backup" sub="Orders, products, coupons, customer notes and settings in one Excel file" />
      <div className={styles.settingRow}>
        <div>
          <strong>Download a copy</strong>
          <small>Keep one somewhere safe every week. It holds customers' names, phones and addresses.</small>
        </div>
        <button type="button" className={styles.miniBtn} disabled={busy} onClick={download}>{busy ? 'Preparing…' : 'Download'}</button>
      </div>
      {error && <p className={ui.error} role="alert">{error}</p>}
    </div>
  );
}

export default function AdminSettings() {
  const { settings, loading, save } = useStoreSettings();
  const [form, setForm] = useState(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [tried, setTried] = useState(false);

  useEffect(() => {
    if (!settings) return;
    setForm({
      name: settings.name ?? '', website: settings.website ?? '', phone: digitsOnly(settings.phone ?? '', 10),
      email: settings.email ?? '', address: settings.address ?? '', pickupAddress: settings.pickupAddress ?? '', reviewLink: settings.reviewLink ?? '',
      gstin: settings.gstin ?? '', invoicePrefix: settings.invoicePrefix ?? STORE.invoicePrefix,
      payments: { ...STORE.payments, ...settings.payments },
      whatsapp: messageTemplates(settings),
    });
  }, [settings]);

  if (loading || !form) return null;

  const dirty = () => setSaved(false);
  const set = (key) => (e) => { setForm((f) => ({ ...f, [key]: e.target.value })); dirty(); };
  const setPayment = (key, value) => { setForm((f) => ({ ...f, payments: { ...f.payments, [key]: value } })); dirty(); };
  const setTemplate = (key) => (text) => { setForm((f) => ({ ...f, whatsapp: { ...f.whatsapp, [key]: text } })); dirty(); };

  // One message per field ('' when it is fine). Shown once the form has been submitted.
  const websiteOk = !form.website.trim() || /^(https?:\/\/)?[a-z0-9-]+(\.[a-z0-9-]+)+(\/\S*)?$/i.test(form.website.trim());
  const errors = {
    name: textError(form.name, { label: 'the store name', max: 60 }),
    website: websiteOk ? '' : 'Enter a website like nesswaelitestore.com.',
    phone: phoneError(form.phone),
    email: emailError(form.email),
    address: textError(form.address, { label: 'the store address', max: 200 }),
    reviewLink: !form.reviewLink.trim() || /^https?:\/\/\S+\.\S+/i.test(form.reviewLink.trim()) ? '' : 'Enter the full link, starting with https://.',
    gstin: !form.gstin || GSTIN.test(form.gstin) ? '' : 'A GSTIN has 15 characters, like 33ABCDE1234F1Z5.',
    invoicePrefix: /^[A-Z0-9]{2,6}$/.test(form.invoicePrefix.trim().toUpperCase()) ? '' : 'Use 2 to 6 letters or numbers.',
    cod: Number(form.payments.codFee) < 0 || (form.payments.codMax !== '' && form.payments.codMax != null && Number(form.payments.codMax) < 1) ? 'The COD limit must be at least ₹1, or leave it empty.' : '',
  };
  const warn = (key) => (tried ? errors[key] : '');

  const submit = async (e) => {
    e.preventDefault();
    setTried(true);
    if (Object.values(errors).some(Boolean)) {
      setSaved(false);
      requestAnimationFrame(() => document.querySelector('form [role="alert"]')?.scrollIntoView({ behavior: 'smooth', block: 'center' }));
      return;
    }
    setSaving(true);
    await save({
      ...form,
      phone: showPhone(form.phone),
      website: form.website.trim(), name: form.name.trim(), email: form.email.trim(), address: form.address.trim(),
      invoicePrefix: form.invoicePrefix.trim().toUpperCase() || STORE.invoicePrefix,
      payments: {
        ...form.payments,
        codFee: Number(form.payments.codFee) || 0,
        codMax: form.payments.codMax === '' || form.payments.codMax == null ? null : Number(form.payments.codMax),
      },
    });
    setSaving(false);
    setSaved(true);
  };

  const noPayments = !PAYMENT_ROWS.some(([key]) => form.payments[key]);

  return (
    <form onSubmit={submit} noValidate>
      <AdminPageHead title="Settings" sub="Store details, payments and WhatsApp messages" />

      <div className={styles.settingsLayout}>
        <div className={styles.settingsCol}>
          <div className={styles.reportCard}>
            <CardHead icon={StoreIcon} title="Store details" sub="Shown on the website, invoices and WhatsApp" />
            <div className={styles.bannerGrid}>
              <label className={ui.field}>
                <span className={ui.label}>Store name</span>
                <input className={`${ui.input} ${badClass(warn('name'))}`} maxLength={60} value={form.name} onChange={set('name')} />
                <Warn msg={warn('name')} />
              </label>
              <label className={ui.field}>
                <span className={ui.label}>Website</span>
                <input className={`${ui.input} ${badClass(warn('website'))}`} data-only="email" maxLength={80} value={form.website} onChange={set('website')} placeholder="nesswaelitestore.com" />
                <Warn msg={warn('website')} />
              </label>
              <label className={ui.field}>
                <span className={ui.label}>Phone / WhatsApp</span>
                <PhoneBox value={form.phone} msg={warn('phone')} onChange={(phone) => { setForm((f) => ({ ...f, phone })); dirty(); }} />
                <Warn msg={warn('phone')} />
              </label>
              <label className={ui.field}>
                <span className={ui.label}>Email</span>
                <span className={`${styles.prefixInput} ${warn('email') ? styles.invalidBox : ''}`}>
                  <MailIcon width={16} height={16} />
                  <input type="email" data-only="email" maxLength={100} value={form.email} onChange={set('email')} aria-invalid={warn('email') ? 'true' : undefined} />
                </span>
                <Warn msg={warn('email')} />
              </label>
            </div>

            <label className={ui.field}>
              <span className={ui.label}>Store address</span>
              <span className={`${styles.prefixInput} ${warn('address') ? styles.invalidBox : ''}`}>
                <PinIcon width={16} height={16} />
                <input maxLength={200} value={form.address} onChange={set('address')} />
              </span>
              <Warn msg={warn('address')} />
            </label>

            <label className={ui.field}>
              <span className={ui.label}>Pickup address</span>
              <span className={styles.prefixInput}>
                <PinIcon width={16} height={16} />
                <input maxLength={200} value={form.pickupAddress} onChange={set('pickupAddress')} />
              </span>
            </label>

            <label className={ui.field}>
              <span className={ui.label}>Google review link</span>
              <input className={`${ui.input} ${badClass(warn('reviewLink'))}`} type="url" data-only="email" maxLength={300} value={form.reviewLink} onChange={set('reviewLink')} placeholder="https://" />
              <Warn msg={warn('reviewLink')} />
              <span className={styles.cardSub}>Sent to customers when you mark an order delivered. Leave blank to stop asking.</span>
            </label>

            <div className={styles.bannerGrid}>
              <label className={ui.field}>
                <span className={ui.label}>GSTIN (for invoices)</span>
                <input className={`${ui.input} ${badClass(warn('gstin'))}`} data-only="gstin" maxLength={15} value={form.gstin} onChange={(e) => { setForm((f) => ({ ...f, gstin: e.target.value.toUpperCase() })); dirty(); }} placeholder="Enter GSTIN" autoComplete="off" />
                <Warn msg={warn('gstin')} />
              </label>
              <label className={ui.field}>
                <span className={ui.label}>Invoice prefix</span>
                <input className={`${ui.input} ${badClass(warn('invoicePrefix'))}`} data-only="gstin" maxLength={6} value={form.invoicePrefix} onChange={(e) => { setForm((f) => ({ ...f, invoicePrefix: e.target.value.toUpperCase() })); dirty(); }} autoComplete="off" />
                <Warn msg={warn('invoicePrefix')} />
                <span className={styles.cardSub}>Used for new order numbers. Orders already placed keep theirs.</span>
              </label>
            </div>
          </div>

          <div className={styles.reportCard}>
            <CardHead icon={CardIcon} title="Payments" sub="Turn payment methods on or off" />
            {PAYMENT_ROWS.map(([key, title, sub]) => (
              <div key={key} className={styles.settingRow}>
                <div>
                  <strong>{title}</strong>
                  <small>{sub}</small>
                </div>
                <Toggle on={Boolean(form.payments[key])} onChange={(v) => setPayment(key, v)} label={title} />
              </div>
            ))}

            {noPayments && <p className={ui.error}>Customers cannot check out with every payment method turned off.</p>}

            {form.payments.cod && (
              <div className={styles.codBox}>
                <label className={ui.field}>
                  <span className={ui.label}>COD extra charge</span>
                  <span className={styles.prefixInput}>
                    <b>₹</b>
                    <input type="number" inputMode="numeric" min="0" max="10000" value={form.payments.codFee ?? ''} onChange={(e) => setPayment('codFee', e.target.value)} placeholder="Enter amount" />
                  </span>
                </label>
                <label className={ui.field}>
                  <span className={ui.label}>Allow COD up to</span>
                  <span className={styles.prefixInput}>
                    <b>₹</b>
                    <input type="number" inputMode="numeric" min="1" max="1000000" value={form.payments.codMax ?? ''} onChange={(e) => setPayment('codMax', e.target.value)} placeholder="No limit" />
                  </span>
                </label>
              </div>
            )}
            <Warn msg={warn('cod')} />
            <p className={styles.cardSub}>
              The COD charge is added to the order total and shown to the customer before they place the order.
            </p>
          </div>
        </div>

        <div className={styles.settingsCol}>
          <div className={styles.reportCard}>
            <CardHead icon={ChatIcon} title="WhatsApp messages" sub="Templates fill in the order details. You tap send in WhatsApp." />
            {TEMPLATES.map((t) => (
              <TemplateCard key={t.key} template={t} value={form.whatsapp[t.key]} onSave={setTemplate(t.key)} />
            ))}
          </div>
          <BackupCard />
        </div>
      </div>

      <div className={styles.actionsRow}>
        <button type="submit" className={ui.btnYellow} disabled={saving}>{saving ? 'Saving…' : 'Save settings'}</button>
        {saved && <span className={ui.hint} style={{ alignSelf: 'center' }}>Saved.</span>}
      </div>
    </form>
  );
}
