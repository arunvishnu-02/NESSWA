import { useEffect, useState } from 'react';
import useStoreSettings from '../useStoreSettings';
import {
  HOME_STATE, INDIAN_STATES, OTHER_STATES, deliveryConfig, isFixedRow, maxDays,
} from '../../data/delivery';
import AdminPageHead from '../AdminPageHead';
import Select from '../Select';
import { PinIcon, TrashIcon, TruckIcon } from '../AdminIcons';
import { STORE } from '../../config';
import ui from '../../styles/ui.module.css';
import styles from '../admin.module.css';

function Toggle({ on, onChange, label }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      className={`${styles.switch} ${on ? styles.switchOn : ''}`}
      onClick={() => onChange(!on)}
    >
      <i />
    </button>
  );
}

function SettingRow({ title, sub, children }) {
  return (
    <div className={styles.settingRow}>
      <div>
        <strong>{title}</strong>
        <small>{sub}</small>
      </div>
      {children}
    </div>
  );
}

export default function AdminDelivery() {
  const { settings, loading, save } = useStoreSettings();
  const [form, setForm] = useState(null);
  const [exchangeDays, setExchangeDays] = useState(STORE.exchangeDays);
  const [adding, setAdding] = useState('');
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    if (!settings) return;
    setForm(deliveryConfig(settings));
    setExchangeDays(settings.exchangeDays ?? STORE.exchangeDays);
  }, [settings]);

  if (loading || !form) return null;

  const dirty = () => setSaved(false);
  const setFlag = (key) => (value) => { setForm((f) => ({ ...f, [key]: value })); dirty(); };
  const setLocal = (key) => (e) => {
    const { value } = e.target;
    setForm((f) => ({ ...f, local: { ...f.local, [key]: value } }));
    dirty();
  };
  const setCell = (i, key) => (e) => {
    const { value } = e.target;
    setForm((f) => ({ ...f, states: f.states.map((s, idx) => (idx === i ? { ...s, [key]: value } : s)) }));
    dirty();
  };

  const addState = (name) => {
    if (!name) return;
    setForm((f) => ({
      ...f,
      // New rows go above "All other states", which stays the catch-all at the bottom.
      states: [
        ...f.states.filter((s) => s.name !== OTHER_STATES),
        { name, note: 'All districts', fee: '', freeAbove: '', time: '' },
        ...f.states.filter((s) => s.name === OTHER_STATES),
      ],
    }));
    setAdding('');
    dirty();
  };

  const removeState = (name) => {
    setForm((f) => ({ ...f, states: f.states.filter((s) => s.name !== name) }));
    dirty();
  };

  const submit = async (e) => {
    e.preventDefault();
    setSaving(true);
    const home = form.states.find((s) => s.name === HOME_STATE);
    // The older flat-fee keys stay in step with the home state, because the storefront copy that
    // reads them ("free across Tamil Nadu on ₹999+") is talking about exactly that row.
    await save({
      delivery: form,
      exchangeDays: Number(exchangeDays) || 0,
      deliveryFee: Number(home?.fee) || 0,
      freeDeliveryMin: home?.freeAbove === '' || home?.freeAbove == null ? null : Number(home.freeAbove),
    });
    setSaving(false);
    setSaved(true);
  };

  const unused = INDIAN_STATES.filter((s) => !form.states.some((row) => row.name === s));

  return (
    <form onSubmit={submit} noValidate>
      <AdminPageHead title="Delivery" sub="Shipping charges by state and the replacement window" />

      <div className={styles.reportCard} style={{ marginBottom: 20 }}>
        <div className={styles.cardHeadRow}>
          <span className={styles.cardIcon}><TruckIcon width={18} height={18} /></span>
          <div>
            <h3>Delivery</h3>
            <p className={styles.cardSub}>Delivery options at checkout</p>
          </div>
        </div>

        <SettingRow title={`Deliver outside ${HOME_STATE}`} sub={`Turn off to sell only inside ${HOME_STATE}`}>
          <Toggle on={form.outsideHomeState} onChange={setFlag('outsideHomeState')} label={`Deliver outside ${HOME_STATE}`} />
        </SettingRow>

        <SettingRow title="Home delivery" sub="Courier to the customer's door">
          <Toggle on={form.homeDelivery} onChange={setFlag('homeDelivery')} label="Home delivery" />
        </SettingRow>

        {/* AK's store pickup, Sunday and nearby-PIN switches are left out: the NESSWA website
            only does home delivery and does not show a delivery date. */}
        <SettingRow title="Replacement window" sub="Days after delivery in which a damaged pack is replaced">
          <span className={styles.daysField}>
            <input
              type="number"
              min="0"
              max="30"
              value={exchangeDays}
              onChange={(e) => { setExchangeDays(e.target.value); dirty(); }}
              aria-label="Replacement window in days"
            />
            <span>days</span>
          </span>
        </SettingRow>

        {!form.homeDelivery && (
          <p className={ui.error}>With home delivery off, customers cannot place orders on the website.</p>
        )}
      </div>

      <div className={styles.reportCard}>
        <div className={styles.cardHeadRow}>
          <span className={styles.cardIcon}><PinIcon width={18} height={18} /></span>
          <div>
            <h3>Delivery charges by state</h3>
            <p className={styles.cardSub}>Customers see the charge at checkout after they pick their state</p>
          </div>
          <span className={styles.tabsSpacer} />
          <Select variant="pill" ariaLabel="Add state" placeholder="+ Add state" value="" onChange={addState} disabled={unused.length === 0}
            options={unused.map((st) => ({ value: st, label: st }))} />
        </div>

        <div className={styles.tableWrap}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th>Area</th><th>Delivery charge</th><th>Free delivery above</th><th>Delivery time</th><th />
              </tr>
            </thead>
            <tbody>
              {form.states.map((row, i) => (
                <tr key={row.name} className={row.name === HOME_STATE ? styles.rowHome : ''}>
                  <td>
                    <div className={styles.areaCell}>
                      <strong>{row.name}</strong>
                      {row.name === HOME_STATE && <span className={styles.homeBadge}>Home state</span>}
                    </div>
                    <small className={styles.cardSub}>{row.note}</small>
                  </td>
                  <td data-label="Delivery charge">
                    <span className={styles.prefixInput}>
                      <b>₹</b>
                      <input type="number" min="0" value={row.fee ?? ''} onChange={setCell(i, 'fee')} placeholder="Enter amount" aria-label={`Delivery charge for ${row.name}`} />
                    </span>
                  </td>
                  <td data-label="Free delivery above">
                    <span className={styles.prefixInput}>
                      <b>₹</b>
                      <input type="number" min="0" value={row.freeAbove ?? ''} onChange={setCell(i, 'freeAbove')} placeholder="Never free" aria-label={`Free delivery above for ${row.name}`} />
                    </span>
                  </td>
                  <td data-label="Delivery time">
                    <input className={ui.input} value={row.time ?? ''} onChange={setCell(i, 'time')} placeholder="e.g. 4–6 days" aria-label={`Delivery time for ${row.name}`} />
                    {row.time && maxDays(row.time) == null && <small className={styles.cardSub}>No number, so no date is shown</small>}
                  </td>
                  <td className={styles.cellActions}>
                    {!isFixedRow(row) && (
                      <button type="button" className={styles.iconAction} aria-label={`Remove ${row.name}`} onClick={() => removeState(row.name)}>
                        <TrashIcon width={16} height={16} />
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <p className={styles.cardSub}>
          The customer picks their state at checkout; the PIN code only prefills it. Leave “Free delivery above”
          empty if a state never gets free delivery, and leave the charge empty to deliver there for free.
          The delivery time sets the date shown on the product page and at checkout: “4–6 days” promises day 6.
        </p>
      </div>

      <div className={styles.actionsRow}>
        <button type="submit" className={ui.btnYellow} disabled={saving}>{saving ? 'Saving…' : 'Save delivery'}</button>
        {saved && <span className={ui.hint} style={{ alignSelf: 'center' }}>Saved.</span>}
      </div>
    </form>
  );
}
