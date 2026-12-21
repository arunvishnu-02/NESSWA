import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { noteKey, saveCustomerContact, saveCustomerNote, useLiveRows } from '../../services/db';
import useAdminOrders from '../useAdminOrders';
import useStoreSettings from '../useStoreSettings';
import {
  CUSTOMER_TABS, SORTS, buildCustomers, countFor, filterCustomers, initialsOf,
  itemsIn, lastSeen, orderDayMonth, searchCustomers, sortCustomers,
} from '../customerData';
import { statusClass, statusLabel } from '../orderStatus';
import { formatMobile } from '../../services/orders';
import { fillTemplate, messageTemplates, orderValues } from '../../data/messages';
import { chatLink } from '../../services/whatsapp';
import { inr } from '../../data/products';
import { STORE } from '../../config';
import AdminPageHead from '../AdminPageHead';
import FilterDropdown from '../FilterDropdown';
import Select from '../Select';
import { ChatIcon, DownloadIcon, EditIcon, PhoneIcon, PinIcon, SearchIcon, SortIcon, XIcon } from '../AdminIcons';
import styles from '../admin.module.css';
import useOverlayLock from '../useOverlayLock';
import useClosing from '../useClosing';
import { digitsOnly, phoneError } from '../formBits';

function CustomerPanel({ customer, note, settings, onSaveNote, onSaveContact, onClose: closeNow }) {
  useOverlayLock();
  const [closing, onClose] = useClosing(closeNow);
  const [draft, setDraft] = useState(note);
  const [saving, setSaving] = useState(false);
  const [editing, setEditing] = useState(false);
  const [phoneDraft, setPhoneDraft] = useState('');
  const [addressDraft, setAddressDraft] = useState('');
  const [contactError, setContactError] = useState('');
  const [phoneProblem, setPhoneProblem] = useState('');
  const [savingContact, setSavingContact] = useState(false);

  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  const startEdit = () => {
    setPhoneDraft(customer.phone);
    setAddressDraft(customer.address ?? '');
    setContactError('');
    setPhoneProblem('');
    setEditing(true);
  };

  const saveContact = async () => {
    const digits = digitsOnly(phoneDraft, 10);
    const problem = phoneError(digits);
    if (problem) { setPhoneProblem(problem); return; }
    setPhoneProblem('');
    setSavingContact(true);
    try {
      await onSaveContact({ phone: digits, address: addressDraft.trim() });
      setEditing(false);
    } catch {
      setContactError('Could not save. Run supabase/customer-contacts.sql in Supabase first, then try again.');
    }
    setSavingContact(false);
  };

  // Reseeded per customer by the key on this component, and when the stored note changes.
  useEffect(() => { setDraft(note); }, [note]);

  const save = async () => {
    setSaving(true);
    await onSaveNote(draft);
    setSaving(false);
  };

  // The newest order gives the greeting something concrete to refer to; with no orders at all we
  // fall back to a bare chat.
  const latest = customer.history[0];
  const message = latest
    ? fillTemplate(messageTemplates(settings).confirmed, orderValues(latest, settings))
    : '';

  return (
    <div className={`${styles.drawerScrim} ${closing ? styles.drawerScrimOut : ''}`} onClick={() => onClose()}>
      <aside className={`${styles.drawer} ${styles.drawerCenter} ${closing ? styles.drawerOut : ''}`} onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label="Customer details">
    <div className={`${styles.sideCard} ${styles.centerCard}`} style={{ position: 'relative' }}>
      <div style={{ position: 'absolute', top: 14, right: 14, display: 'flex', gap: 12 }}>
        <button
          type="button"
          className={styles.iconAction}
          aria-label="Edit phone number and address"
          title="Edit phone number and address"
          onClick={editing ? () => setEditing(false) : startEdit}
        >
          <EditIcon width={16} height={16} />
        </button>
        <button type="button" className={styles.iconAction} aria-label="Close" onClick={onClose}><XIcon width={16} height={16} /></button>
      </div>
      <div className={styles.customerHead}>
        <span className={styles.avatar}>{initialsOf(customer.name)}</span>
        <div>
          <strong>{customer.name}</strong>
          <small>{customer.type} · Customer since {customer.since}</small>
        </div>
      </div>

      <div className={styles.statTiles}>
        <div><span>Orders</span><b>{customer.orders}</b></div>
        <div><span>Spent</span><b>{inr(customer.spent)}</b></div>
        <div><span>Avg. order</span><b>{inr(customer.avg)}</b></div>
      </div>

      <div className={styles.sideSection}>
        <h4>Contact</h4>
        {editing ? (
          <>
            <input
              className={`${styles.templateInput} ${phoneProblem ? styles.inputBad : ''}`}
              value={phoneDraft}
              onChange={(e) => { setPhoneDraft(digitsOnly(e.target.value, 10)); setPhoneProblem(''); }}
              data-only="phone"
              maxLength={20}
              inputMode="numeric"
              placeholder="10-digit mobile number"
              aria-label="Phone number"
            />
            <textarea
              className={styles.templateInput}
              rows={3}
              value={addressDraft}
              onChange={(e) => setAddressDraft(e.target.value)}
              maxLength={200}
              placeholder="Address"
              aria-label="Address"
            />
            {phoneProblem && <span className={styles.fieldWarn} role="alert">{phoneProblem}</span>}
            {contactError && <span className={styles.fieldWarn} role="alert">{contactError}</span>}
            <div className={styles.noteActions}>
              <button type="button" className={styles.miniBtn} onClick={saveContact} disabled={savingContact}>{savingContact ? 'Saving…' : 'Save'}</button>
              <button type="button" className={styles.miniBtn} onClick={() => setEditing(false)} disabled={savingContact}>Cancel</button>
            </div>
          </>
        ) : (
          <>
            <p><PhoneIcon width={14} height={14} />{formatMobile(customer.phone)}</p>
            {customer.address && <p><PinIcon width={14} height={14} />{customer.address}</p>}
          </>
        )}
        <p className={styles.sideNote}>Last order {lastSeen(customer)}</p>
      </div>

      <div className={styles.sideDivider} />

      <div className={styles.sideSection}>
        <h4>Order history</h4>
        {customer.history.map((o) => (
          <div key={o.id} className={styles.historyRow}>
            <div>
              <Link to={`/admin/orders/${o.id}`}><strong>#{o.id}</strong></Link>
              <small>{orderDayMonth(o)} · {itemsIn(o)} item{itemsIn(o) === 1 ? '' : 's'}</small>
            </div>
            <div className={styles.historyRight}>
              <b>{inr(o.total ?? 0)}</b>
              <span className={`${styles.statusPill} ${statusClass(o.status, styles)}`}>{statusLabel(o.status, { pickup: o.deliveryType === 'Store pickup', admin: true })}</span>
            </div>
          </div>
        ))}
      </div>

      <div className={styles.sideDivider} />

      <div className={styles.sideSection}>
        <h4>Note</h4>
        <textarea
          className={styles.templateInput}
          rows={3}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="e.g. Orders every month. Prefers the 500g Mutton Masala."
          aria-label={`Note about ${customer.name}`}
        />
        <div className={styles.noteActions}>
          <button type="button" className={styles.miniBtn} onClick={save} disabled={saving || draft === note}>
            {saving ? 'Saving…' : 'Save note'}
          </button>
          <span className={styles.sideNote}>Only you can see this.</span>
        </div>
      </div>

      <a className={styles.waBtn} href={chatLink(message, customer.phone)} target="_blank" rel="noopener noreferrer">
        <ChatIcon width={16} height={16} />Message on WhatsApp
      </a>
    </div>
      </aside>
    </div>
  );
}

export default function AdminCustomers() {
  const { orders, loading } = useAdminOrders();
  const { rows: profiles } = useLiveRows('profiles');
  const { rows: contactRows } = useLiveRows('customer_contacts', { order: false });
  const { rows: noteRows } = useLiveRows('customer_notes', { order: false });
  const { settings } = useStoreSettings();

  const [tab, setTab] = useState('All');
  const [sort, setSort] = useState('recent');
  const [term, setTerm] = useState('');
  const [params, setParams] = useSearchParams();
  // /admin/customers?customer=<mobile> (the arrow on an order) opens that customer's panel straight away.
  const [picked, setPicked] = useState(() => params.get('customer'));
  useEffect(() => {
    if (params.has('customer')) setParams({}, { replace: true });
  }, [params, setParams]);

  const customers = useMemo(() => buildCustomers(orders, profiles, contactRows), [orders, profiles, contactRows]);
  const notes = useMemo(() => Object.fromEntries(noteRows.map((r) => [r.mobile, r.note])), [noteRows]);

  const shown = useMemo(
    () => sortCustomers(searchCustomers(filterCustomers(customers, tab), term), sort),
    [customers, tab, term, sort],
  );

  // Nothing is open until a customer is picked; the details then slide in as a panel.
  const selected = customers.find((c) => c.mobile === picked) ?? null;
  const repeatCount = countFor(customers, 'Repeat buyers');

  const exportCsv = () => {
    const rows = [
      ['Customer', 'City', 'Phone', 'Type', 'Orders', 'Total spent', 'Last order'],
      ...shown.map((c) => [c.name, c.city, c.phone, c.type, c.orders, c.spent, c.lastOrder]),
    ];
    const csv = rows.map((r) => r.map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`).join(',')).join('\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
    const a = document.createElement('a');
    a.href = url; a.download = `nesswa-customers-${Date.now()}.csv`; a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <>
      <AdminPageHead
        title="Customers"
        sub={`${customers.length} customer${customers.length === 1 ? '' : 's'} · ${repeatCount} repeat buyer${repeatCount === 1 ? '' : 's'}`}
      />

      <div className={styles.ordersFiltersRow}>
        <div className={`${styles.statusTabs} ${styles.desktopOnly}`}>
          {CUSTOMER_TABS.map((t) => (
            <button key={t} type="button" className={`${styles.statusTab} ${tab === t ? styles.statusTabActive : ''}`} onClick={() => setTab(t)}>
              {t} <span className={styles.statusTabCount}>{countFor(customers, t)}</span>
            </button>
          ))}
        </div>
        <FilterDropdown
          label="Show"
          value={tab}
          onChange={setTab}
          options={CUSTOMER_TABS.map((t) => ({ value: t, label: t, count: countFor(customers, t) }))}
        />
        <span className={styles.tabsSpacer} />
        <div className={styles.ordersFilterTools}>
          <label className={styles.prefixInput} style={{ width: 220 }}>
            <SearchIcon width={16} height={16} />
            <input value={term} onChange={(e) => setTerm(e.target.value)} placeholder="Name, phone or city" aria-label="Search customers" />
          </label>
          <Select variant="pill" ariaLabel="Sort customers" icon={<SortIcon width={14} height={14} />} value={sort} onChange={setSort}
            options={Object.entries(SORTS).map(([v, l]) => ({ value: v, label: l }))} />
          <button type="button" className={`${styles.pillBtn} ${styles.iconOnlyMobile}`} onClick={exportCsv} aria-label="Export" title="Export">
            <DownloadIcon width={16} height={16} /><span className={styles.desktopOnly}>Export</span>
          </button>
        </div>
      </div>

      <div>
        <div>
          <div className={styles.panel}>
            <div className={styles.tableWrap}>
              <table className={styles.table}>
                <thead>
                  <tr><th>Customer</th><th>Phone</th><th>Type</th><th>Orders</th><th>Total spent</th><th>Last order</th></tr>
                </thead>
                <tbody>
                  {shown.map((c) => (
                    <tr key={c.mobile} className={`${styles.clickRow} ${selected?.mobile === c.mobile ? styles.rowPicked : ''}`} onClick={() => setPicked(c.mobile)}>
                      <td>
                        <button type="button" className={styles.rowBtn}>
                          <strong>{c.name}</strong>
                          <div className={styles.cardSub}>{c.city || '—'}</div>
                        </button>
                      </td>
                      <td data-label="Phone">{formatMobile(c.phone)}</td>
                      <td data-label="Type">
                        <span className={`${styles.statusPill} ${c.type === 'Repeat' ? styles.stDelivered : styles.stExpired}`}>{c.type}</span>
                      </td>
                      <td data-label="Orders">{c.orders}</td>
                      <td data-label="Total spent">{inr(c.spent)}</td>
                      <td data-label="Last order">{c.lastOrder}</td>
                    </tr>
                  ))}
                  {!loading && shown.length === 0 && (
                    <tr><td colSpan={6} className={styles.empty}>{term ? 'No customers match that search.' : 'No customers yet.'}</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        {selected && (
              <CustomerPanel
                key={selected.mobile}
                customer={selected}
                note={notes[noteKey(selected.mobile)] ?? ''}
                settings={settings ?? STORE}
                onSaveNote={(text) => saveCustomerNote(selected.mobile, text)}
                onSaveContact={(contact) => saveCustomerContact(selected.mobile, contact)}
                onClose={() => setPicked(null)}
              />
        )}
      </div>
    </>
  );
}
