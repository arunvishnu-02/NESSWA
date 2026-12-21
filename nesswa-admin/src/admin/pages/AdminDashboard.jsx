import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { useProducts } from '../../context/ProductsContext';
import { inr } from '../../data/products';
import useAdmin from '../useAdmin';
import useAdminOrders from '../useAdminOrders';
import AdminPageHead from '../AdminPageHead';
import { statusClass, statusLabel } from '../orderStatus';
import styles from '../admin.module.css';

const DAY_MS = 86400000;
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const LOW_STOCK_MAX = 5;

const startOfDay = (d) => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; };
const orderDate = (o) => new Date(o.createdAt);

export default function AdminDashboard() {
  const { admin } = useAdmin();
  const { orders: allOrders } = useAdminOrders();
  // Cancelled orders and checkouts that were never paid for are kept on record but are not sales.
  const orders = useMemo(() => allOrders.filter((o) => !o.unpaid && o.status !== 'Cancelled'), [allOrders]);
  const { products } = useProducts();
  // Online orders the website saved with a Razorpay payment id, waiting for the shop to confirm the
  // money in the Razorpay dashboard (there is no server to ask Razorpay automatically).
  const toCheck = useMemo(() => allOrders.filter((o) => o.status === 'Awaiting payment' && o.paymentRef?.paymentId).length, [allOrders]);

  const today = startOfDay(new Date());
  const todaysOrders = orders.filter((o) => orderDate(o) >= today);
  const todayRevenue = todaysOrders.reduce((n, o) => n + (o.total ?? 0), 0);

  const lowStock = useMemo(() => products.reduce((n, p) => n + Object.values(p.stock ?? {}).filter((q) => q > 0 && q <= LOW_STOCK_MAX).length, 0), [products]);

  const last7 = useMemo(() => {
    const days = Array.from({ length: 7 }, (_, i) => startOfDay(new Date(Date.now() - (6 - i) * DAY_MS)));
    return days.map((day) => {
      const dayOrders = orders.filter((o) => { const d = orderDate(o); return d >= day && d < new Date(day.getTime() + DAY_MS); });
      return { day, label: DAYS[day.getDay()], total: dayOrders.reduce((n, o) => n + (o.total ?? 0), 0), count: dayOrders.length };
    });
  }, [orders]);
  const weekTotal = last7.reduce((n, d) => n + d.total, 0);
  const maxDay = Math.max(1, ...last7.map((d) => d.total));

  const categories = useMemo(() => {
    const byId = Object.fromEntries(products.map((p) => [p.id, p]));
    const totals = {};
    let grand = 0;
    for (const o of orders) {
      for (const item of o.items ?? []) {
        const cat = byId[item.productId]?.categoryLabel ?? 'Other';
        totals[cat] = (totals[cat] ?? 0) + item.price;
        grand += item.price;
      }
    }
    return Object.entries(totals)
      .map(([label, amount]) => ({ label, pct: grand ? Math.round((amount / grand) * 100) : 0 }))
      .sort((a, b) => b.pct - a.pct)
      .slice(0, 5);
  }, [orders, products]);

  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';

  return (
    <>
      <AdminPageHead
        title={`${greeting}, ${admin?.name?.split(' ')[0] ?? 'there'}`}
        sub={`Here's how NESSWA is doing today · ${new Date().toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })}`}
      >
        <Link to="/admin/products/new" className={styles.ctaBtn}>+ Add product</Link>
      </AdminPageHead>

      <div className={styles.kpis}>
        <div className={`${styles.kpiCard} ${styles.dark}`}>
          <p className={styles.kpiLabel}>Today's revenue</p>
          <p className={styles.kpiValue}>{inr(todayRevenue)}</p>
        </div>
        <div className={styles.kpiCard}>
          <p className={styles.kpiLabel}>Orders today</p>
          <p className={styles.kpiValue}>{todaysOrders.length}</p>
        </div>
        <div className={styles.kpiCard}>
          <p className={styles.kpiLabel}>Payments to check</p>
          <p className={styles.kpiValue}>{toCheck}</p>
          <p className={styles.kpiDelta}>confirm in Razorpay</p>
        </div>
        <div className={styles.kpiCard}>
          <p className={styles.kpiLabel}>Low stock items</p>
          <p className={styles.kpiValue}>{lowStock}</p>
          {lowStock > 0 && <p className={`${styles.kpiDelta} ${styles.kpiDown}`}>restock needed</p>}
        </div>
      </div>

      <div className={styles.splitGrid}>
        <div className={styles.panel}>
          <div className={styles.panelHead}>
            <div>
              <h3>Sales — last 7 days</h3>
              <p className={styles.pageSub}>{inr(weekTotal)} total · all sales</p>
            </div>
          </div>
          <div className={styles.panelBody} style={{ display: 'flex', alignItems: 'flex-end', gap: 16, height: 220 }}>
            {last7.map((d) => (
              <div key={d.label + d.day} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8 }}>
                <div style={{ width: '100%', maxWidth: 40, height: `${Math.max(6, (d.total / maxDay) * 160)}px`, borderRadius: 8, background: d.total ? 'var(--brand-ink)' : 'var(--border-default)' }} title={`${inr(d.total)} · ${d.count} orders`} />
                <span style={{ fontSize: 12, color: 'var(--text-secondary)' }}>{d.label}</span>
              </div>
            ))}
          </div>
        </div>

        <div className={styles.panel}>
          <div className={styles.panelHead}><h3>Top categories</h3></div>
          <div className={styles.panelBody} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            {categories.length === 0 && <p className={styles.pageSub}>No sales yet.</p>}
            {categories.map((c) => (
              <div key={c.label}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, fontWeight: 700, marginBottom: 4 }}>
                  <span>{c.label}</span><span>{c.pct}%</span>
                </div>
                <div style={{ height: 6, borderRadius: 999, background: 'var(--border-default)' }}>
                  <div style={{ width: `${c.pct}%`, height: '100%', borderRadius: 999, background: 'var(--brand-yellow)' }} />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className={styles.panel}>
        <div className={styles.panelHead}>
          <h3>Recent orders</h3>
          <Link to="/admin/orders" className={styles.pageSub}>View all →</Link>
        </div>
        <div className={styles.tableWrap}>
          <table className={styles.table}>
            <thead><tr><th>Order</th><th>Customer</th><th>Items</th><th>Amount</th><th>Status</th></tr></thead>
            <tbody>
              {orders.slice(0, 5).map((o) => (
                <tr key={o.id}>
                  <td><Link to={`/admin/orders/${o.id}`}>#{o.id}</Link></td>
                  <td data-label="Customer">{o.customerName}</td>
                  <td data-label="Items">{o.items?.length ?? 0}</td>
                  <td data-label="Amount">{inr(o.total ?? 0)}</td>
                  <td data-label="Status"><span className={`${styles.statusPill} ${statusClass(o.status, styles)}`}>{statusLabel(o.status, { pickup: o.deliveryType === 'Store pickup', admin: true })}</span></td>
                </tr>
              ))}
              {orders.length === 0 && <tr><td colSpan={5} className={styles.empty}>No orders yet.</td></tr>}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}
