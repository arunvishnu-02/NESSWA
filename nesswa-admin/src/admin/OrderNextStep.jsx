import { useState } from 'react';
import { adminSetOrderStatus } from '../services/orders';
import { COURIERS, OWN_DELIVERY, isPickup, nextStep, readShipping, statusLabel } from '../data/orderStatus';
import { XIcon } from './AdminIcons';
import ui from '../styles/ui.module.css';
import styles from './admin.module.css';
import useOverlayLock from './useOverlayLock';
import useClosing from './useClosing';
import SuggestInput from './SuggestInput';

const EMAIL_NOTE = {
  sent: (o) => `Email sent to ${o.email}.`,
  'no-address': () => 'This customer gave no email address. Send the update on WhatsApp.',
  off: () => 'Email is not set up on the server. Send the update on WhatsApp.',
  failed: () => 'The email could not be sent. Send the update on WhatsApp.',
  whatsapp: () => 'Let the customer know with Send update on WhatsApp.',
  none: () => '',
};
export const emailNote = ({ order, email }) => EMAIL_NOTE[email]?.(order) ?? '';

// Asks for the courier and tracking ID, then marks the order shipped. Opened again on a shipped
// order, it corrects those details.
export function ShipModal({ order, onClose: closeNow, onDone }) {
  useOverlayLock();
  const [closing, onClose] = useClosing(closeNow);
  const [form, setForm] = useState({ courier: order.courier ?? '', trackingId: order.trackingId ?? '', trackingLink: order.trackingLink ?? '' });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const set = (key) => (e) => { setForm((f) => ({ ...f, [key]: e.target.value })); setError(''); };
  const own = form.courier.trim() === OWN_DELIVERY;

  const submit = async (e) => {
    e.preventDefault();
    const { value, error: problem } = readShipping(form);
    if (problem) { setError(problem); return; }
    setSaving(true);
    try {
      onDone(await adminSetOrderStatus(order, 'Shipped', value));
      onClose();
    } catch (err) {
      setError(err.message);
      setSaving(false);
    }
  };

  return (
    <div className={`${styles.overlay} ${closing ? styles.overlayOut : ''}`} onClick={onClose}>
      <form className={styles.modal} style={{ display: 'flex', flexDirection: 'column', gap: 14 }} role="dialog" aria-modal="true" aria-label="Shipping details" onClick={(e) => e.stopPropagation()} onSubmit={submit} noValidate>
        <div className={styles.modalHead} style={{ marginBottom: 0 }}>
          <div>
            <h3 className={styles.sideCardTitle}>{order.status === 'Shipped' ? 'Change tracking details' : 'Ship this order'}</h3>
            <p className={styles.sideNote}>Order #{order.id} · {order.customerName}</p>
          </div>
          <button type="button" className={styles.iconAction} aria-label="Close" onClick={onClose}><XIcon width={16} height={16} /></button>
        </div>
        <label className={ui.field}>
          <span className={ui.label}>Courier</span>
          <SuggestInput className={ui.input} value={form.courier} onChange={(courier) => { setForm((f) => ({ ...f, courier })); setError(''); }}
            options={COURIERS} placeholder="Choose or type a name" autoFocus />
        </label>
        <label className={ui.field}>
          <span className={ui.label}>Tracking ID{own ? ' (not needed)' : ''}</span>
          <input className={ui.input} maxLength={40} value={form.trackingId} onChange={set('trackingId')} placeholder="Number on the courier receipt" autoComplete="off" />
        </label>
        <label className={ui.field}>
          <span className={ui.label}>Tracking link (optional)</span>
          <input className={ui.input} type="url" inputMode="url" maxLength={300} value={form.trackingLink} onChange={set('trackingLink')} placeholder="https://" autoComplete="off" />
        </label>
        {error && <p className={ui.error} role="alert">{error}</p>}
        <div className={styles.sideSplit}>
          <button type="button" className={ui.btnOutline} onClick={onClose} disabled={saving}>Back</button>
          <button type="submit" className={ui.btnYellow} disabled={saving}>{saving ? 'Saving…' : order.status === 'Shipped' ? 'Save' : 'Mark shipped'}</button>
        </div>
      </form>
    </div>
  );
}

// The one button an order needs next: Accept, then Shipped, then Delivered.
export default function OrderNextStep({ order, onDone, className }) {
  const [busy, setBusy] = useState(false);
  const [shipping, setShipping] = useState(false);
  const pickup = isPickup(order);
  const next = nextStep(order.status);
  if (!next) return null;

  const label = next === 'Accepted' ? 'Accept order' : `Mark ${statusLabel(next, { pickup }).toLowerCase()}`;
  const go = async () => {
    if (next === 'Shipped' && !pickup) { setShipping(true); return; }
    setBusy(true);
    try { onDone(await adminSetOrderStatus(order, next)); } catch (err) { onDone({ error: err.message }); }
    setBusy(false);
  };

  return (
    <>
      <button type="button" className={className ?? styles.nextBtn} onClick={go} disabled={busy}>{busy ? 'Saving…' : label}</button>
      {shipping && <ShipModal order={order} onClose={() => setShipping(false)} onDone={onDone} />}
    </>
  );
}
