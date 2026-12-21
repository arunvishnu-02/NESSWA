import { Fragment, useEffect, useMemo, useState } from 'react';
import { useDialog } from '../dialogs';
import { useLiveRows, rowToCoupon, saveCoupon, deleteCoupon } from '../../services/db';
import { useProducts } from '../../context/ProductsContext';
import { deriveCategories, inr } from '../../data/products';
import { COUPON_TABS, couponStatus, statusClass, offerLabel, usedLabel, validLabel } from '../../data/coupons';
import { defaultBanners } from '../../config';
import useStoreSettings from '../useStoreSettings';
import AdminPageHead from '../AdminPageHead';
import FilterDropdown from '../FilterDropdown';
import Select from '../Select';
import DateField from '../DateField';
import { CheckIcon, CopyIcon, DownloadIcon, EditIcon, PlusIcon, TrashIcon, XIcon } from '../AdminIcons';
import useOverlayLock from '../useOverlayLock';
import useClosing from '../useClosing';
import ui from '../../styles/ui.module.css';
import styles from '../admin.module.css';

const BLANK = {
  code: '', kind: 'percent', percent: '15', amount: '', minOrder: '',
  startsAt: '', endsAt: '', appliesTo: '', usageLimit: '', active: true, autoSchedule: true,
};

const toForm = (c) => ({
  code: c.code,
  kind: c.kind,
  percent: c.percent ?? '',
  amount: c.amount ?? '',
  minOrder: c.minOrder || '',
  startsAt: c.startsAt ?? '',
  endsAt: c.endsAt ?? '',
  appliesTo: c.appliesTo ?? '',
  usageLimit: c.usageLimit ?? '',
  active: c.active,
  autoSchedule: c.autoSchedule !== false,
});

// One message per field ('' when the field is fine), so each warning sits under its own box.
function validate(form) {
  const code = form.code.trim();
  const errors = { code: '', discount: '', minOrder: '', dates: '', limit: '' };
  if (!code) errors.code = 'Enter a coupon code.';
  else if (code.length < 3) errors.code = 'The code must be at least 3 characters.';
  else if (!/^[A-Za-z0-9_-]+$/.test(code)) errors.code = 'Use letters, numbers, - or _ only.';
  if (form.kind === 'percent') {
    const pct = Number(form.percent);
    if (!pct || pct <= 0 || pct > 90) errors.discount = 'Enter a percentage between 1 and 90.';
  } else {
    const amt = Number(form.amount);
    if (!amt || amt <= 0) errors.discount = 'Enter an amount above ₹0.';
  }
  if (form.usageLimit !== '' && Number(form.usageLimit) < 1) errors.limit = 'The limit must be at least 1, or leave it empty.';
  if (form.autoSchedule && form.startsAt && form.endsAt && form.endsAt < form.startsAt) errors.dates = 'The end date is before the start date.';
  return errors;
}

// The right-hand panel. It is the same card in both states — editing only locks the code, adds
// the on/off switch and swaps the footer actions.
// The caller remounts this with a `key` when the selected coupon changes, so the form seeds itself
// once per coupon. That deliberately leaves half-typed edits alone when the live rows refresh
// underneath (someone else redeeming a coupon shouldn't wipe what is being typed here).
function CouponPanel({ coupon, categories, onCancel, onSaved, onClose }) {
  const dialog = useDialog();
  const editing = Boolean(coupon);
  const [form, setForm] = useState(() => (coupon ? toForm(coupon) : BLANK));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [tried, setTried] = useState(false);
  const errors = validate(form);
  const bad = (key) => (tried ? errors[key] : '');

  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));

  const submit = async (e) => {
    e.preventDefault();
    setTried(true);
    if (Object.values(errors).some(Boolean)) { setError('Fix the highlighted fields.'); return; }
    setError('');
    setSaving(true);
    try {
      await saveCoupon({ ...form, code: form.code.trim().toUpperCase() });
      onSaved();
    } catch {
      setError('Could not save that coupon. Try again.');
    }
    setSaving(false);
  };

  const remove = async () => {
    const sure = await dialog.confirm({ title: `Delete coupon ${coupon.code}?`, message: 'Customers will no longer be able to use it. Orders already placed keep their discount.', confirmLabel: 'Delete', cancelLabel: 'Keep it', danger: true, onTop: true });
    if (!sure) return;
    setSaving(true);
    try {
      await deleteCoupon(coupon.code);
      onSaved();
    } catch {
      setError('Could not delete that coupon. Try again.');
      setSaving(false);
    }
  };

  const status = editing ? couponStatus(coupon) : null;

  return (
    <form className={`${styles.sideCard} ${styles.couponForm}`} onSubmit={submit} noValidate>
      <div className={styles.modalHead} style={{ marginBottom: 0 }}>
        <h2 className={styles.sideCardTitle}>{editing ? 'Edit coupon' : 'New coupon'}</h2>
        {onClose && <button type="button" className={styles.iconAction} aria-label="Close" onClick={onClose}><XIcon width={16} height={16} /></button>}
      </div>

      {editing && (
        <div className={styles.sideMeta}>
          <span className={`${styles.statusPill} ${statusClass(status, styles)}`}>{status}</span>
          <span className={styles.sideNote}>
            Used {coupon.usedCount} {coupon.usageLimit != null ? `of ${coupon.usageLimit} ` : ''}
            {coupon.usedCount === 1 ? 'time' : 'times'}
          </span>
        </div>
      )}

      <div className={styles.toggleRow}>
        <div style={{ flex: 1 }}>
          <strong>Coupon is {form.active ? 'on' : 'off'}</strong>
          <small>{form.active ? 'Turn off to stop it at checkout without deleting it.' : 'Turn on to let customers use it.'}</small>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={form.active}
          aria-label="Coupon is on"
          className={`${styles.switch} ${form.active ? styles.switchOn : ''}`}
          onClick={() => setForm((f) => ({ ...f, active: !f.active }))}
        >
          <i />
        </button>
      </div>

      <label className={ui.field}>
        <span className={ui.label}>Coupon code</span>
        <input
          className={`${ui.input} ${bad('code') ? styles.inputBad : ''}`}
          data-only="code"
          maxLength={20}
          value={form.code}
          onChange={(e) => setForm((f) => ({ ...f, code: e.target.value.toUpperCase() }))}
          placeholder="e.g. PONGAL15"
          disabled={editing}
          autoComplete="off"
          style={editing ? { opacity: 0.7 } : undefined}
        />
        {bad('code') && <span className={styles.fieldWarn} role="alert">{bad('code')}</span>}
        {editing && <span className={styles.sideNote}>Code can’t change after it has been used. Make a new coupon for a new code.</span>}
      </label>

      <div className={ui.field}>
        <span className={ui.label}>Discount type</span>
        <div className={styles.segment}>
          {[['percent', '% off'], ['amount', '₹ off']].map(([kind, label]) => (
            <button
              key={kind}
              type="button"
              className={`${styles.segmentBtn} ${form.kind === kind ? styles.segmentOn : ''}`}
              onClick={() => setForm((f) => ({ ...f, kind }))}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className={styles.fieldRow}>
        <label className={ui.field}>
          <span className={ui.label}>Discount</span>
          <div className={`${styles.prefixInput} ${bad('discount') ? styles.invalidBox : ''}`}>
            <b>{form.kind === 'percent' ? '%' : '₹'}</b>
            {form.kind === 'percent'
              ? <input type="number" inputMode="numeric" min="1" max="90" value={form.percent} onChange={set('percent')} aria-label="Discount percentage" />
              : <input type="number" inputMode="numeric" min="1" max="100000" value={form.amount} onChange={set('amount')} aria-label="Discount amount in rupees" />}
          </div>
          {bad('discount') && <span className={styles.fieldWarn} role="alert">{bad('discount')}</span>}
        </label>
        <label className={ui.field}>
          <span className={ui.label}>Min. order</span>
          <div className={styles.prefixInput}>
            <b>₹</b>
            <input type="number" inputMode="numeric" min="0" max="1000000" value={form.minOrder} onChange={set('minOrder')} placeholder="0" aria-label="Minimum order value" />
          </div>
        </label>
      </div>

      <div className={ui.field}>
        <span className={ui.label}>Schedule</span>
        <div className={styles.segment}>
          {[[true, 'Automatic · by dates'], [false, 'Manual · on / off']].map(([auto, label]) => (
            <button key={label} type="button" className={`${styles.segmentBtn} ${form.autoSchedule === auto ? styles.segmentOn : ''}`}
              onClick={() => setForm((f) => ({ ...f, autoSchedule: auto }))}>{label}</button>
          ))}
        </div>
        <span className={styles.sideNote}>
          {form.autoSchedule
            ? 'Switches on at the start date and off after the end date, by itself.'
            : 'Dates are ignored. The coupon works whenever its on / off switch is on.'}
        </span>
      </div>

      <div className={styles.fieldRow}>
        <div className={ui.field}>
          <span className={ui.label}>Starts</span>
          <DateField value={form.startsAt} onChange={(startsAt) => setForm((f) => ({ ...f, startsAt }))} disabled={!form.autoSchedule}
            placeholder="Immediately" ariaLabel="Start date" invalid={Boolean(bad('dates'))} />
        </div>
        <div className={ui.field}>
          <span className={ui.label}>Ends</span>
          <DateField value={form.endsAt} onChange={(endsAt) => setForm((f) => ({ ...f, endsAt }))} disabled={!form.autoSchedule}
            min={form.startsAt || undefined} placeholder="Never" ariaLabel="End date" invalid={Boolean(bad('dates'))} />
        </div>
      </div>
      {bad('dates') && <span className={styles.fieldWarn} role="alert">{bad('dates')}</span>}

      <div className={ui.field}>
        <span className={ui.label}>Applies to</span>
        <Select value={form.appliesTo} ariaLabel="Applies to" onChange={(appliesTo) => setForm((f) => ({ ...f, appliesTo }))}
          options={[{ value: '', label: 'All products' }, ...categories.map((c) => ({ value: c.name, label: c.name }))]} />
      </div>

      <label className={ui.field}>
        <span className={ui.label}>Usage limit</span>
        <input className={`${ui.input} ${bad('limit') ? styles.inputBad : ''}`} type="number" inputMode="numeric" min="1" max="1000000" value={form.usageLimit} onChange={set('usageLimit')} placeholder="Unlimited" />
        {bad('limit') && <span className={styles.fieldWarn} role="alert">{bad('limit')}</span>}
      </label>


      {error && <p className={ui.error} role="alert">{error}</p>}

      <button type="submit" className={`${ui.btnYellow} ${ui.block}`} disabled={saving}>
        <CheckIcon width={16} height={16} />
        {saving ? 'Saving…' : editing ? 'Save changes' : 'Create coupon'}
      </button>

      {editing && (
        <>
          <div className={styles.sideSplit}>
            <button type="button" className={ui.btnOutline} onClick={onCancel} disabled={saving}>Cancel</button>
            <button type="button" className={styles.dangerBtn} onClick={remove} disabled={saving}>Delete coupon</button>
          </div>
          <p className={styles.sideNote}>Changes apply to new orders only. Orders already placed keep their discount.</p>
        </>
      )}
    </form>
  );
}

// The website's announcement bar, saved into the same live settings row the storefront reads.
// Up to three messages, shown side by side with a | between them.
function BannersCard() {
  const { settings, loading, save } = useStoreSettings();
  const [form, setForm] = useState(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    if (settings) setForm({ strip1: '', strip2: '', strip3: '', heroBadge: '', ...settings.banners });
  }, [settings]);

  if (loading || !form) return null;

  // A blank field is not an empty banner — it means "use the sentence built from the pricing
  // settings", which is what the placeholder shows.
  const fallback = defaultBanners(settings);
  const set = (key) => (e) => { setForm((f) => ({ ...f, [key]: e.target.value })); setSaved(false); };

  const submit = async (e) => {
    e.preventDefault();
    setSaving(true);
    await save({ banners: form });
    setSaving(false);
    setSaved(true);
  };

  const strip = [form.strip1 || fallback.strip1, form.strip2 || fallback.strip2, form.strip3 || fallback.strip3].filter(Boolean);

  const fields = [
    ['strip1', 'Announcement bar, message 1'],
    ['strip2', 'Announcement bar, message 2'],
    ['strip3', 'Announcement bar, message 3'],
  ];

  return (
    <form className={styles.panel} onSubmit={submit} noValidate>
      <div className={styles.panelHead}><h3>Announcement bar</h3></div>
      <div className={styles.panelBody} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <p className={styles.pageSub}>Text shown on nesswaelitestore.com. Changes go live when you save.</p>
        <div className={styles.stripPreview}>
          {strip.length === 0
            ? <span>Announcement bar is empty</span>
            : strip.map((msg, i) => (
              // eslint-disable-next-line react/no-array-index-key -- fixed three slots, never reordered
              <Fragment key={i}>
                {i > 0 && <i />}
                <span>{msg}</span>
              </Fragment>
            ))}
        </div>
        <div className={styles.bannerGrid}>
          {fields.map(([key, label]) => (
            <label key={key} className={ui.field}>
              <span className={ui.label}>{label}</span>
              <input className={ui.input} maxLength={120} value={form[key]} onChange={set(key)} placeholder={fallback[key] || 'Optional'} />
            </label>
          ))}
        </div>
      </div>
      <div className={styles.actionsRow}>
        <button type="submit" className={ui.btnYellow} disabled={saving}>{saving ? 'Saving…' : 'Save announcement'}</button>
        {saved && <span className={ui.hint} style={{ alignSelf: 'center' }}>Saved.</span>}
      </div>
    </form>
  );
}

// Phones: the coupon form slides in from the right over the page instead of sitting under the list.
// `children` gets the close function, so Cancel and Save play the closing animation too.
function CouponDrawer({ title, onClose: closeNow, children }) {
  useOverlayLock();
  const [closing, onClose] = useClosing(closeNow);
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className={`${styles.drawerScrim} ${closing ? styles.drawerScrimOut : ''}`} onClick={() => onClose()}>
      <aside className={`${styles.drawer} ${closing ? styles.drawerOut : ''}`} onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label={title}>
        {children(onClose)}
      </aside>
    </div>
  );
}

const fmtDate = (iso) => (iso ? new Date(`${String(iso).slice(0, 10)}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '');

// One plain sentence about where the coupon stands and what happens next.
function statusNote(c) {
  const status = couponStatus(c);
  const auto = c.autoSchedule !== false;
  if (status === 'Off') return 'Switched off. Customers cannot use it, whatever its dates say.';
  if (status === 'Scheduled') return `Starts on ${fmtDate(c.startsAt)}. It switches on by itself that day.`;
  if (status === 'Expired') return c.usageLimit != null && c.usedCount >= c.usageLimit ? 'Used up: it reached its usage limit.' : `Ended on ${fmtDate(c.endsAt)}.`;
  return `Customers can use it now.${auto && c.endsAt ? ` It switches off by itself after ${fmtDate(c.endsAt)}.` : ''}`;
}

// What opens when a row is clicked: every detail of the coupon, read only, with Edit and Delete
// buttons. The on / off switch and the schedule mode are changed in the Edit panel.
function CouponDetails({ coupon: c, onClose, onEdit, onDelete }) {
  const status = couponStatus(c);
  const auto = c.autoSchedule !== false;
  const rows = [
    ['Offer', offerLabel(c)],
    ['Switch', c.active ? 'On' : 'Off'],
    ['Schedule', auto ? 'Automatic · by dates' : 'Manual · on / off'],
    ['Minimum order', c.minOrder ? inr(c.minOrder) : 'None'],
    ['Applies to', c.appliesTo || 'All products'],
    ['Used', `${c.usedCount}${c.usageLimit != null ? ` of ${c.usageLimit}` : ''} time${c.usedCount === 1 ? '' : 's'}${c.usageLimit == null ? ' · no limit' : ''}`],
    ['Starts', auto ? fmtDate(c.startsAt) || 'Immediately' : 'Ignored (manual)'],
    ['Ends', auto ? fmtDate(c.endsAt) || 'Never' : 'Ignored (manual)'],
    ['Created', fmtDate(c.createdAt) || '—'],
  ];

  return (
    <div className={styles.sideCard}>
      <div className={styles.modalHead} style={{ marginBottom: 0 }}>
        <h2 className={styles.sideCardTitle}>{c.code}</h2>
        <button type="button" className={styles.iconAction} aria-label="Close" onClick={onClose}><XIcon width={16} height={16} /></button>
      </div>

      <div className={styles.sideMeta}>
        <span className={`${styles.statusPill} ${statusClass(status, styles)}`}>{status}</span>
        <span className={styles.sideNote}>{statusNote(c)}</span>
      </div>

      <div className={styles.exchangeSummary}>
        {rows.map(([k, v]) => <div key={k}><span>{k}</span><strong>{v}</strong></div>)}
      </div>

      <p className={styles.sideNote}>To turn it on or off, or change its schedule, use Edit.</p>

      <div className={styles.sideSplit}>
        <button type="button" className={ui.btnOutline} onClick={onEdit}><EditIcon width={16} height={16} />Edit</button>
        <button type="button" className={styles.dangerBtn} onClick={onDelete}>Delete</button>
      </div>
    </div>
  );
}

export default function AdminCoupons() {
  const { rows, loading } = useLiveRows('coupons');
  const { products } = useProducts();
  const [tab, setTab] = useState('All');
  // What the slide-in panel shows: 'view' (the coupon's details), 'edit' or 'new'.
  const [panel, setPanel] = useState(null);
  const editingCode = panel?.code ?? null;
  const [copied, setCopied] = useState('');
  const dialog = useDialog();
  const openNew = () => setPanel({ mode: 'new', code: null });
  const openView = (code) => setPanel({ mode: 'view', code });
  const openEdit = (code) => setPanel({ mode: 'edit', code });
  const doneEditing = () => setPanel(null);

  const coupons = useMemo(() => rows.map(rowToCoupon), [rows]);
  const categories = useMemo(() => deriveCategories(products), [products]);

  const withStatus = useMemo(() => coupons.map((c) => ({ ...c, status: couponStatus(c) })), [coupons]);
  const shown = tab === 'All' ? withStatus : withStatus.filter((c) => c.status === tab);
  const countFor = (t) => (t === 'All' ? withStatus.length : withStatus.filter((c) => c.status === t).length);

  // The edited coupon is read back out of the live rows, so a change saved here (or by another
  // admin) refreshes the panel instead of leaving a stale copy on screen.
  const editing = withStatus.find((c) => c.code === editingCode) ?? null;
  useEffect(() => {
    if (editingCode && !loading && !coupons.some((c) => c.code === editingCode)) setPanel(null);
  }, [editingCode, coupons, loading]);

  // Delete straight from the list row, with the same confirmation as inside the form.
  const removeCoupon = async (c) => {
    const sure = await dialog.confirm({ title: `Delete coupon ${c.code}?`, message: 'Customers will no longer be able to use it. Orders already placed keep their discount.', confirmLabel: 'Delete', cancelLabel: 'Keep it', danger: true });
    if (!sure) return;
    try {
      await deleteCoupon(c.code);
      if (editingCode === c.code) doneEditing();
    } catch {
      await dialog.alert({ title: 'Could not delete the coupon', message: `${c.code} was not deleted. Try again.` });
    }
  };

  const copy = async (code) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(code);
      setTimeout(() => setCopied(''), 1500);
    } catch { /* clipboard blocked — the code is on screen to copy by hand */ }
  };

  const exportCsv = () => {
    const rowsOut = [
      ['Code', 'Offer', 'Min order', 'Valid', 'Used', 'Limit', 'Status'],
      ...shown.map((c) => [c.code, offerLabel(c), c.minOrder || 0, validLabel(c), c.usedCount, c.usageLimit ?? 'Unlimited', c.status]),
    ];
    const csv = rowsOut.map((r) => r.map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`).join(',')).join('\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
    const a = document.createElement('a');
    a.href = url; a.download = `nesswa-coupons-${Date.now()}.csv`; a.click();
    URL.revokeObjectURL(url);
  };

  const activeCount = countFor('Active');

  return (
    <>
      <AdminPageHead title="Coupons & offers" sub={`${activeCount} active coupon${activeCount === 1 ? '' : 's'} · the website's announcement bar is set here`}>
        <button type="button" className={styles.ctaBtn} onClick={openNew}>
          <PlusIcon width={16} height={16} color="var(--brand-yellow)" />New coupon
        </button>
      </AdminPageHead>

      <div className={`${styles.ordersFiltersRow} ${styles.filtersInlineMobile}`}>
        <div className={`${styles.statusTabs} ${styles.desktopOnly}`}>
          {COUPON_TABS.map((t) => (
            <button key={t} type="button" className={`${styles.statusTab} ${tab === t ? styles.statusTabActive : ''}`} onClick={() => setTab(t)}>
              {t} <span className={styles.statusTabCount}>{countFor(t)}</span>
            </button>
          ))}
        </div>
        <FilterDropdown
          label="Status"
          value={tab}
          onChange={setTab}
          options={COUPON_TABS.map((t) => ({ value: t, label: t, count: countFor(t) }))}
        />
        <div className={styles.ordersFilterTools}>
          <button type="button" className={`${styles.pillBtn} ${styles.iconOnlyMobile}`} onClick={exportCsv} aria-label="Export" title="Export">
            <DownloadIcon width={16} height={16} /><span className={styles.desktopOnly}>Export</span>
          </button>
        </div>
      </div>

      <div className={styles.couponLayout}>
        <div className={styles.couponMain}>
          <div className={styles.panel}>
            <div className={styles.tableWrap}>
              <table className={styles.table}>
                <thead>
                  <tr><th>Code</th><th>Offer</th><th>Min order</th><th>Valid</th><th>Used</th><th>Status</th><th>Actions</th></tr>
                </thead>
                <tbody>
                  {shown.map((c) => (
                    <tr key={c.code} className={`${styles.rowClickable} ${c.code === editingCode ? styles.rowPicked : ''}`} onClick={() => openView(c.code)}>
                      <td>
                        <span className={styles.codeChip}>
                          <span className={styles.rowBtn}>{c.code}</span>
                          <button type="button" aria-label={`Copy ${c.code}`} onClick={(e) => { e.stopPropagation(); copy(c.code); }}>
                            {copied === c.code ? <CheckIcon width={13} height={13} /> : <CopyIcon width={13} height={13} />}
                          </button>
                        </span>
                      </td>
                      <td data-label="Offer">{offerLabel(c)}</td>
                      <td data-label="Min order">{c.minOrder ? inr(c.minOrder) : '—'}</td>
                      <td data-label="Valid">{validLabel(c)}</td>
                      <td data-label="Used">{usedLabel(c)}</td>
                      <td data-label="Status"><span className={`${styles.statusPill} ${statusClass(c.status, styles)}`}>{c.status}</span></td>
                      <td className={`${styles.cellActions} ${styles.actionsTopRight}`}>
                        <div className={styles.rowActions}>
                          <button type="button" className={styles.iconAction} aria-label={`Edit ${c.code}`} title="Edit" onClick={(e) => { e.stopPropagation(); openEdit(c.code); }}><EditIcon width={16} height={16} /></button>
                          <button type="button" className={styles.iconAction} aria-label={`Delete ${c.code}`} title="Delete" onClick={(e) => { e.stopPropagation(); removeCoupon(c); }}><TrashIcon width={16} height={16} /></button>
                        </div>
                      </td>
                    </tr>
                  ))}
                  {!loading && shown.length === 0 && (
                    <tr><td colSpan={7} className={styles.empty}>{tab === 'All' ? 'No coupons yet.' : `No ${tab.toLowerCase()} coupons.`}</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <BannersCard />
        </div>

      </div>

      {panel && (
        <CouponDrawer title={panel.mode === 'new' ? 'New coupon' : panel.mode === 'edit' ? 'Edit coupon' : 'Coupon details'} onClose={doneEditing}>
          {(close) => (panel.mode === 'view' && editing ? (
            <CouponDetails key={`view-${editingCode}`} coupon={editing} onClose={close} onEdit={() => openEdit(editingCode)} onDelete={() => removeCoupon(editing)} />
          ) : (
            <CouponPanel
              key={`${panel.mode}-${editingCode ?? 'new'}`}
              coupon={panel.mode === 'edit' ? editing : null}
              categories={categories}
              onCancel={panel.mode === 'edit' ? () => openView(editingCode) : close}
              onSaved={panel.mode === 'edit' ? () => openView(editingCode) : close}
              onClose={close}
            />
          ))}
        </CouponDrawer>
      )}
    </>
  );
}
