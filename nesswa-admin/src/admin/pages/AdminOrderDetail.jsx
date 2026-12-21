import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import useAdminOrders from '../useAdminOrders';
import useStoreSettings from '../useStoreSettings';
import StartExchangeModal from '../StartExchangeModal';
import WhatsAppPanel from '../WhatsAppPanel';
import OrderNextStep, { ShipModal, emailNote } from '../OrderNextStep';
import { AWAITING_PAYMENT, STATUSES, statusClass, statusLabel } from '../orderStatus';
import { isPickup } from '../../data/orderStatus';
import { adminMarkPaid, adminSetOrderStatus, exchangeWindow, paymentText } from '../../services/orders';
import { inr } from '../../data/products';
import { STORE } from '../../config';
import AdminPageHead from '../AdminPageHead';
import { useDialog } from '../dialogs';
import { ArrowLeftIcon, ArrowRightIcon, DownloadIcon, RefreshIcon } from '../AdminIcons';
import { exportInvoice } from '../invoiceExport';
import printStyles from './AdminOrderDetail.module.css';
import ui from '../../styles/ui.module.css';
import styles from '../admin.module.css';

export default function AdminOrderDetail() {
  const { id } = useParams();
  const { orders, loading } = useAdminOrders();
  const { settings } = useStoreSettings();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [exchanging, setExchanging] = useState(false);
  const [shipping, setShipping] = useState(false);
  const [note, setNote] = useState('');
  const [exporting, setExporting] = useState(false);
  const dialog = useDialog();

  const order = orders.find((o) => o.id === id);

  if (loading) return null;
  if (!order) {
    return (
      <div className={styles.panel}><div className={styles.empty}>
        <p>Order #{id} was not found.</p>
        <Link to="/admin/orders" className={ui.btnOutline} style={{ marginTop: 12 }}>Back to orders</Link>
      </div></div>
    );
  }

  const pickup = isPickup(order);
  const label = (status) => statusLabel(status, { pickup, admin: true });
  const done = (result) => {
    setError(result.error ?? '');
    setNote(result.error ? '' : `Order is now ${label(result.order.status)}. ${emailNote(result)}`);
  };
  // For corrections. The usual way forward is the Next step button.
  const changeStatus = async (status) => {
    if (status === order.status) return;
    if (status === 'Shipped' && !pickup) { setShipping(true); return; }
    if (status === 'Cancelled' && !(await dialog.confirm({ title: `Cancel order #${order.id}?`, message: 'Its stock goes back on the shelf. Let the customer know on WhatsApp.', confirmLabel: 'Cancel order', cancelLabel: 'Keep order', danger: true }))) return;
    setSaving(true);
    try { done(await adminSetOrderStatus(order, status)); } catch (err) { done({ error: err.message }); }
    setSaving(false);
  };
  const markPaid = async () => {
    const checked = await dialog.confirm({ title: 'Payment checked in Razorpay?', message: `Only continue if Razorpay → Payments shows ${order.paymentRef?.paymentId || 'this payment'} as Captured for ${inr(order.total)}. The order then moves to New, ready to pack.`, confirmLabel: 'Yes, mark paid', cancelLabel: 'Not yet' });
    if (!checked) return;
    setSaving(true);
    try { done(await adminMarkPaid(order)); } catch (err) { done({ error: err.message }); }
    setSaving(false);
  };
  const razorpayId = order.paymentRef?.paymentId;

  const subtotal = order.items?.reduce((n, i) => n + i.price, 0) ?? 0;
  const store = settings ?? STORE;
  // Builds the invoice as a PDF file and downloads it.
  const exportPdf = async () => {
    setExporting(true);
    try {
      await exportInvoice({ order, store, subtotal, payment: paymentText(order), pickup });
    } catch (err) {
      setError(err.message || 'Could not make the PDF. Try again.');
    }
    setExporting(false);
  };
  const exchangeDays = store.exchangeDays;
  const exchangeOpen = exchangeWindow(order, exchangeDays).open;

  return (
    <>
      <div className={printStyles.screenOnly}>
        <Link to="/admin/orders" className={styles.pageSub} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, marginBottom: 14 }}>
          <ArrowLeftIcon width={14} height={14} />Back to orders
        </Link>

        <AdminPageHead title={`Order #${order.id}`} sub={`Placed ${order.placedAt} · ${paymentText(order)}`}>
          <button type="button" className={ui.btnOutline} onClick={exportPdf} disabled={exporting}><DownloadIcon width={16} height={16} />{exporting ? 'Preparing…' : 'Export'}</button>
        </AdminPageHead>

        <div className={styles.splitGrid} style={{ alignItems: 'start' }}>
          <div>
            <div className={styles.panel}>
              <div className={styles.panelHead}><h3>Items</h3></div>
              <div className={styles.tableWrap}>
                <table className={styles.table}>
                  <thead><tr><th>Product</th><th>Variant</th><th>Qty</th><th>Price</th></tr></thead>
                  <tbody>
                    {order.items?.map((i) => (
                      <tr key={`${i.productId}-${i.variant}`}>
                        <td>{i.name}</td><td data-label="Variant">{i.variant}</td><td data-label="Qty">{i.qty}</td><td data-label="Price">{inr(i.price)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className={styles.panelBody} style={{ borderTop: '1px solid var(--border-default)' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}><span>Subtotal</span><strong>{inr(subtotal)}</strong></div>
                {order.discount > 0 && <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}><span>Discount</span><strong>-{inr(order.discount)}</strong></div>}
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}><span>Delivery</span><strong>{order.deliveryFee ? inr(order.deliveryFee) : 'Free'}</strong></div>
                {order.codFee > 0 && <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}><span>COD charge</span><strong>{inr(order.codFee)}</strong></div>}
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 16 }}><span>Total</span><strong>{inr(order.total ?? subtotal)}</strong></div>
              </div>
            </div>

            <div className={styles.panel}>
              <div className={styles.panelHead}>
                <h3>Status</h3>
                <span className={`${styles.statusPill} ${statusClass(order.status, styles)}`}>{label(order.status)}</span>
              </div>
              <div className={styles.panelBody} style={{ display: 'flex', flexDirection: 'column', gap: 16, alignItems: 'flex-start' }}>
                {order.stockShort && <p className={ui.error}>This was paid after its stock had been sold to someone else. Check your stock, or refund the customer in Razorpay.</p>}
                {order.status === AWAITING_PAYMENT && razorpayId && (
                  <div className={styles.sideNote}>
                    <p style={{ margin: '0 0 8px' }}>
                      The customer finished paying on the website. Razorpay payment ID <strong>{razorpayId}</strong>.
                      Open <a href="https://dashboard.razorpay.com/app/payments" target="_blank" rel="noopener noreferrer">Razorpay → Payments</a> and
                      check it shows <strong>Captured</strong> for <strong>{inr(order.total)}</strong>. Then mark it paid. Do not pack it before that.
                    </p>
                    <button type="button" className={ui.btnYellow} disabled={saving} onClick={markPaid}>Payment checked: mark paid</button>
                  </div>
                )}
                {order.status === AWAITING_PAYMENT && !razorpayId && (
                  <p className={styles.sideNote}>
                    The customer opened the payment window but did not finish paying. Do not pack this. If they do not pay,
                    cancel it to put the stock back.
                  </p>
                )}
                {order.status !== AWAITING_PAYMENT && razorpayId && (
                  <p className={styles.sideNote}>Razorpay payment ID <strong>{razorpayId}</strong>{order.paymentChecked ? ' · checked' : ''}</p>
                )}
                {note && <p className={styles.orderNote} style={{ margin: 0 }} role="status">{note}</p>}
                {error && <p className={ui.error} role="alert">{error}</p>}

                <OrderNextStep order={order} onDone={done} className={ui.btnYellow} />

                {!pickup && order.courier && (
                  <div>
                    <p><strong>{order.courier}</strong>{order.trackingId && ` · Tracking ID ${order.trackingId}`}</p>
                    {order.trackingLink && <a className={styles.pageSub} href={order.trackingLink} target="_blank" rel="noopener noreferrer">Open tracking link</a>}
                    {order.status === 'Shipped' && <div><button type="button" className={styles.miniBtn} style={{ marginTop: 8 }} onClick={() => setShipping(true)}>Change tracking details</button></div>}
                  </div>
                )}

                {order.status === AWAITING_PAYMENT && (
                  <button type="button" className={ui.btnOutline} disabled={saving} onClick={() => changeStatus('Cancelled')}>Cancel order</button>
                )}

                {order.status !== AWAITING_PAYMENT && (
                  <div>
                    <p className={styles.sideNote} style={{ marginBottom: 8 }}>Made a mistake? Pick the right status:</p>
                    <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                      {STATUSES.map((s) => (
                        <button key={s} type="button" disabled={saving}
                          className={`${styles.statusPill} ${statusClass(s, styles)}`}
                          style={{ border: s === order.status ? '2px solid var(--brand-ink)' : '2px solid transparent', cursor: 'pointer' }}
                          onClick={() => changeStatus(s)}>
                          {label(s)}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>

          <div>
            <div className={styles.panel}>
              <div className={styles.panelHead}><h3>Actions</h3></div>
              <div className={styles.panelBody} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <button type="button" className={ui.btnOutline} onClick={() => window.print()}>
                  <DownloadIcon width={16} height={16} />Print invoice
                </button>
                {order.exchangeRequest && !order.exchange && (
                  <p>
                    <strong>Customer asked for a replacement</strong><br />
                    {order.exchangeRequest.item} · {order.exchangeRequest.currentSize} → {order.exchangeRequest.newSize}<br />
                    {order.exchangeRequest.reason}{order.exchangeRequest.note && ` · “${order.exchangeRequest.note}”`}
                  </p>
                )}
                {order.status !== 'Delivered' && !order.exchange ? null : order.exchange ? (
                  <p className={styles.sideNote}>
                    Replacement started {order.exchange.startedOn} · {order.exchange.reason}
                  </p>
                ) : (
                  <>
                    <button type="button" className={ui.btnOutline} onClick={() => setExchanging(true)} disabled={!exchangeOpen}>
                      <RefreshIcon width={16} height={16} />Start replacement (within {exchangeDays} days)
                    </button>
                    {!exchangeOpen && <p className={styles.sideNote}>The {exchangeDays}-day replacement window has closed for this order.</p>}
                  </>
                )}
              </div>
            </div>

            <div className={styles.panel}>
              <div className={styles.panelHead}>
                <h3>Customer</h3>
                <Link
                  to={`/admin/customers?customer=${String(order.mobile ?? '').replace(/\D/g, '').slice(-10)}`}
                  className={styles.iconAction}
                  aria-label={`View ${order.customerName}'s details`}
                  title="View customer details"
                >
                  <ArrowRightIcon width={16} height={16} />
                </Link>
              </div>
              <div className={styles.panelBody}>
                <p><strong>{order.customerName}</strong></p>
                <p className={styles.pageSub}>{order.mobile}</p>
              </div>
            </div>
            <div className={styles.panel}>
              <div className={styles.panelHead}><h3>{order.deliveryType}</h3></div>
              <div className={styles.panelBody}>
                <p>{order.address}</p>
                <p className={styles.pageSub} style={{ marginTop: 8 }}>Expected {order.deliveryBy}</p>
              </div>
            </div>

            <WhatsAppPanel key={order.status} order={order} settings={store} />
          </div>
        </div>
      </div>

      {/* Printable invoice: hidden on screen, shown only by window.print() (see AdminOrderDetail.module.css) */}
      <div className={printStyles.printOnly}>
        <div className={printStyles.invHead}>
          <div className={printStyles.invBrand}>
            <h1>{store.name}</h1>
            <p>{store.address}</p>
            <p>{store.phone}{store.email ? ` · ${store.email}` : ''}</p>
            {store.gstin && <p>GSTIN: {store.gstin}</p>}
          </div>
          <div className={printStyles.invMeta}>
            <h2>INVOICE</h2>
            <dl>
              <dt>Order no.</dt><dd>#{order.id}</dd>
              <dt>Date</dt><dd>{order.placedAt}</dd>
              <dt>Payment</dt><dd>{paymentText(order)}</dd>
            </dl>
          </div>
        </div>

        <div className={printStyles.invParties}>
          <div>
            <h3>Bill to</h3>
            <p><strong>{order.customerName}</strong></p>
            <p>{order.mobile}</p>
            {order.email && <p>{order.email}</p>}
          </div>
          <div>
            <h3>{pickup ? 'Pickup' : 'Ship to'}</h3>
            <p>{order.address}</p>
          </div>
        </div>

        <table className={printStyles.printTable}>
          <thead>
            <tr><th className={printStyles.colNo}>#</th><th>Item</th><th>Pack</th><th className={printStyles.num}>Qty</th><th className={printStyles.num}>Amount</th></tr>
          </thead>
          <tbody>
            {order.items?.map((i, n) => (
              <tr key={`${i.productId}-${i.variant}`}>
                <td className={printStyles.colNo}>{n + 1}</td><td>{i.name}</td><td>{i.variant}</td>
                <td className={printStyles.num}>{i.qty}</td><td className={printStyles.num}>{inr(i.price)}</td>
              </tr>
            ))}
          </tbody>
        </table>

        <table className={printStyles.invTotals}>
          <tbody>
            <tr><td>Subtotal</td><td className={printStyles.num}>{inr(subtotal)}</td></tr>
            {order.discount > 0 && <tr><td>Discount{order.couponCode ? ` (${order.couponCode})` : ''}</td><td className={printStyles.num}>−{inr(order.discount)}</td></tr>}
            <tr><td>Delivery</td><td className={printStyles.num}>{order.deliveryFee ? inr(order.deliveryFee) : 'Free'}</td></tr>
            {order.codFee > 0 && <tr><td>COD charge</td><td className={printStyles.num}>{inr(order.codFee)}</td></tr>}
            <tr className={printStyles.grand}><td>Total</td><td className={printStyles.num}>{inr(order.total ?? subtotal)}</td></tr>
          </tbody>
        </table>

        <p className={printStyles.invThanks}>Thank you for shopping with {store.name}.</p>
      </div>

      {shipping && <ShipModal order={order} onClose={() => setShipping(false)} onDone={done} />}
      {exchanging && <StartExchangeModal order={order} onClose={() => setExchanging(false)} />}
    </>
  );
}
