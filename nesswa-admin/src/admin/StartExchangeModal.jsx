import { useMemo, useState } from 'react';
import useAdminProducts from './useAdminProducts';
import useStoreSettings from './useStoreSettings';
import { EXCHANGE_METHODS, EXCHANGE_REASONS, exchangeWindow, startExchange } from '../services/orders';
import { chatLink, exchangeStartedMessage } from '../services/whatsapp';
import { inr } from '../data/products';
import { STORE } from '../config';
import { CheckIcon, XIcon } from './AdminIcons';
import ui from '../styles/ui.module.css';
import styles from './admin.module.css';
import useOverlayLock from './useOverlayLock';
import useClosing from './useClosing';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const dayMonth = (d) => `${d.getDate()} ${MONTHS[d.getMonth()]}`;

// The size an item was bought in. Variant labels read "Blue · L", so the size is whichever part
// matches one of the product's own sizes rather than a fixed position in the string.
const sizeOf = (item, product) => {
  const parts = String(item.variant ?? '').split('·').map((p) => p.trim());
  return (product?.sizes ?? []).find((s) => parts.some((p) => p.toLowerCase() === String(s).toLowerCase())) ?? null;
};

export default function StartExchangeModal({ order, onClose: closeNow }) {
  useOverlayLock();
  const [closing, onClose] = useClosing(closeNow);
  const { products } = useAdminProducts();
  const { settings } = useStoreSettings();
  const exchangeDays = settings?.exchangeDays ?? STORE.exchangeDays;

  const items = order.items ?? [];
  const [pickedIndex, setPickedIndex] = useState(0);
  const [toSize, setToSize] = useState('');
  const [reason, setReason] = useState(EXCHANGE_REASONS[0]);
  const [method, setMethod] = useState('store');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const picked = items[pickedIndex];
  const product = useMemo(() => products.find((p) => p.id === picked?.productId), [products, picked]);
  const fromSize = picked ? sizeOf(picked, product) : null;
  const sizes = product?.sizes ?? [];
  const allowed = exchangeWindow(order, exchangeDays);

  const unitPrice = picked && picked.qty ? Math.round(picked.price / picked.qty) : (picked?.price ?? 0);

  const submit = async () => {
    // A replacement is normally the same pack again, so no choice means the size they bought.
    setSaving(true);
    setError('');
    // Opened now, while we are still inside the click, because browsers block a popup opened
    // after an await. It is pointed at WhatsApp once the exchange is actually saved.
    const tab = window.open('', '_blank');
    if (tab) tab.opener = null;
    const exchange = {
      reason,
      method,
      items: [{
        productId: picked.productId,
        name: picked.name,
        variant: picked.variant,
        fromSize,
        toSize: toSize || fromSize || null,
        price: unitPrice,
      }],
      priceDifference: 0,
    };
    try {
      await startExchange(order, exchange);
      const link = chatLink(exchangeStartedMessage(order, exchange, settings ?? STORE), order.mobile);
      if (tab) tab.location.replace(link); else window.open(link, '_blank', 'noopener');
      onClose();
    } catch {
      tab?.close();
      setError('Could not start the replacement. Try again.');
      setSaving(false);
    }
  };

  return (
    <div className={`${styles.overlay} ${closing ? styles.overlayOut : ''}`} onClick={onClose}>
      <div className={styles.exchangeModal} role="dialog" aria-modal="true" aria-label="Start replacement" onClick={(e) => e.stopPropagation()}>
        <div className={styles.modalHead}>
          <div>
            <h3 className={styles.sideCardTitle}>Start replacement</h3>
            <p className={styles.sideNote}>Order #{order.id} · {order.customerName} · {order.mobile}</p>
          </div>
          <button type="button" className={styles.iconAction} aria-label="Close" onClick={onClose}><XIcon width={16} height={16} /></button>
        </div>

        <p className={`${styles.windowNote} ${allowed.open ? '' : styles.windowClosed}`}>
          {allowed.knownDelivery ? `Delivered ${dayMonth(allowed.from)} · ` : `Placed ${dayMonth(allowed.from)} · `}
          {allowed.open
            ? `day ${allowed.day} of ${allowed.totalDays} · replacement allowed till ${dayMonth(allowed.until)}`
            : `the ${allowed.totalDays}-day window closed on ${dayMonth(allowed.until)}`}
        </p>

        <div className={styles.exchangeStep}>
          <h4>1. Which item is being replaced?</h4>
          {items.map((item, i) => (
            <button
              key={`${item.productId}-${item.variant}`}
              type="button"
              className={`${styles.pickRow} ${i === pickedIndex ? styles.pickRowOn : ''}`}
              onClick={() => { setPickedIndex(i); setToSize(''); }}
            >
              <span className={`${styles.pickBox} ${i === pickedIndex ? styles.pickBoxOn : ''}`}>
                {i === pickedIndex && <CheckIcon width={14} height={14} />}
              </span>
              <span className={styles.pickThumb} />
              <span className={styles.pickText}>
                <strong>{item.name}</strong>
                <small>{[item.variant, inr(item.price)].filter(Boolean).join(' · ')}</small>
              </span>
            </button>
          ))}
        </div>

        {sizes.length > 0 && (
          <div className={styles.exchangeStep}>
            <div className={styles.stepLabelRow}>
              <h4>2. Replace with pack size (optional)</h4>
              {fromSize && <span className={styles.sideNote}>Was {fromSize}</span>}
            </div>
            <div className={styles.sizeGrid}>
              {sizes.map((s) => {
                const stock = product.stock?.[s] ?? 0;
                const current = fromSize && String(s).toLowerCase() === String(fromSize).toLowerCase();
                const out = stock <= 0;
                return (
                  <button
                    key={s}
                    type="button"
                    disabled={out}
                    className={`${styles.sizeChip} ${(toSize || fromSize) === s ? styles.sizeChipOn : ''} ${out ? styles.sizeChipOut : ''}`}
                    onClick={() => setToSize(s)}
                  >
                    <strong>{s}</strong>
                    <small>{out ? 'out' : current ? `same · ${stock} left` : `${stock} left`}</small>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <div className={styles.exchangeStep}>
          <h4>3. Reason</h4>
          <div className={styles.chipRow}>
            {EXCHANGE_REASONS.map((r) => (
              <button key={r} type="button" className={`${styles.reasonChip} ${reason === r ? styles.reasonChipOn : ''}`} onClick={() => setReason(r)}>
                {r}
              </button>
            ))}
          </div>
        </div>

        <div className={styles.exchangeStep}>
          <h4>4. Does the customer send it back?</h4>
          <div className={styles.methodRow}>
            <button type="button" className={`${styles.methodCard} ${method === 'store' ? styles.methodCardOn : ''}`} onClick={() => setMethod('store')}>
              <strong>{EXCHANGE_METHODS.store}</strong>
              <small>They sent a photo on WhatsApp</small>
            </button>
            <button type="button" className={`${styles.methodCard} ${method === 'courier' ? styles.methodCardOn : ''}`} onClick={() => setMethod('courier')}>
              <strong>{EXCHANGE_METHODS.courier}</strong>
              <small>By courier; add tracking later</small>
            </button>
          </div>
        </div>

        <div className={styles.exchangeSummary}>
          <div><span>Damaged / wrong</span><strong>{picked?.name}{fromSize ? ` · ${fromSize}` : ''}</strong></div>
          <div><span>Send</span><strong>{picked?.name}{(toSize || fromSize) ? ` · ${toSize || fromSize}` : ''}</strong></div>
          <div><span>Price difference</span><strong>₹0 · same price</strong></div>
        </div>

        <p className={styles.sideNote}>
          Opens WhatsApp with the “Replacement” message for this customer.
        </p>

        {error && <p className={ui.error}>{error}</p>}

        <div className={styles.sideSplit}>
          <button type="button" className={ui.btnOutline} onClick={onClose} disabled={saving}>Cancel</button>
          <button type="button" className={styles.waBtn} onClick={submit} disabled={saving || !picked}>
            {saving ? 'Starting…' : 'Start replacement & send WhatsApp'}
          </button>
        </div>
      </div>
    </div>
  );
}
