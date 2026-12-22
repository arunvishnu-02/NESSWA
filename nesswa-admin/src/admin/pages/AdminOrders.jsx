import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { useDialog } from '../dialogs';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import NewOrderDrawer from '../NewOrderDrawer';
import useAdminOrders from '../useAdminOrders';
import OrderNextStep, { emailNote } from '../OrderNextStep';
import { AWAITING_PAYMENT, STATUSES, statusClass, statusLabel } from '../orderStatus';
import { adminSetOrderStatus, cityOf } from '../../services/orders';
import { inr, variantLabel } from '../../data/products';
import useAdminProducts from '../useAdminProducts';
import AdminPageHead from '../AdminPageHead';
import { CalendarIcon, DownloadIcon, MoreIcon, PlusIcon, SortIcon } from '../AdminIcons';
import FilterDropdown from '../FilterDropdown';
import Select from '../Select';
import useScrollLock from '../useScrollLock';
import styles from '../admin.module.css';

const RANGES = { 7: 'Last 7 days', 30: 'Last 30 days', 90: 'Last 90 days', 0: 'All time' };
// Shorter names for the toolbar buttons on a phone; the lists keep the full names.
const SORTS = { newest: 'Newest first', oldest: 'Oldest first', high: 'Highest amount', low: 'Lowest amount' };
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const WEEKDAYS_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const orderDate = (o) => new Date(o.createdAt);
const monthKey = (d) => `${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
const formatToday = (d) => `${WEEKDAYS_SHORT[d.getDay()]}, ${d.getDate()} ${MONTHS_SHORT[d.getMonth()]} ${d.getFullYear()}`;

function RowMenu({ order, onDone }) {
  const dialog = useDialog();
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState({ top: 0, right: 0 });
  const ref = useRef(null);
  const menuRef = useRef(null);
  useScrollLock(open, menuRef);

  useEffect(() => {
    if (!open) return undefined;
    const onDocClick = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    const close = () => setOpen(false);
    document.addEventListener('mousedown', onDocClick);
    window.addEventListener('scroll', close, true);
    window.addEventListener('resize', close);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      window.removeEventListener('scroll', close, true);
      window.removeEventListener('resize', close);
    };
  }, [open]);

  const toggle = () => {
    if (!open && ref.current) {
      const r = ref.current.getBoundingClientRect();
      setPos({ top: r.bottom + 6, right: window.innerWidth - r.right });
    }
    setOpen((v) => !v);
  };

  const cancel = async () => {
    setOpen(false);
    const sure = await dialog.confirm({ title: `Cancel order #${order.id}?`, message: 'Its stock goes back on the shelf. Let the customer know on WhatsApp.', confirmLabel: 'Cancel order', cancelLabel: 'Keep order', danger: true });
    if (!sure) return;
    try { onDone(await adminSetOrderStatus(order, 'Cancelled')); } catch (err) { onDone({ error: err.message }); }
  };

  return (
    <div className={styles.menuWrap} ref={ref}>
      <button type="button" className={styles.iconAction} aria-label="More actions" onClick={toggle}><MoreIcon width={16} height={16} /></button>
      {open && (
        <div ref={menuRef} className={styles.menu} style={{ position: 'fixed', top: pos.top, right: pos.right }}>
          <Link to={`/admin/orders/${order.id}`} className={styles.menuItem} onClick={() => setOpen(false)}>View details</Link>
          {order.status !== 'Cancelled' && order.status !== 'Delivered' && (
            <button type="button" className={`${styles.menuItem} ${styles.menuItemDanger}`} onClick={cancel}>Cancel order</button>
          )}
        </div>
      )}
    </div>
  );
}

export default function AdminOrders() {
  const { orders, loading } = useAdminOrders();
  const { pathname } = useLocation();
  const { products } = useAdminProducts();
  // The photo for an order line: the exact pack that was ordered, else the product's main photo.
  const photoOf = useMemo(() => {
    const byId = new Map(products.map((p) => [p.id, p]));
    return (item) => {
      const p = item && byId.get(item.productId);
      if (!p) return '';
      const v = (p.variants ?? []).find((x) => variantLabel(p, x.options) === item.variant);
      return v?.image?.url || p.images?.[0]?.url || '';
    };
  }, [products]);
  const go = useNavigate();
  const creating = pathname.replace(/\/$/, '') === '/admin/orders/new';
  const [tab, setTab] = useState('All');
  const [sort, setSort] = useState('newest');
  const [range, setRange] = useState(30);
  const [result, setResult] = useState(null);
  const navigate = useNavigate();

  const filtered = useMemo(() => {
    let list = orders;
    if (range) { const since = Date.now() - range * 86400000; list = list.filter((o) => orderDate(o).getTime() >= since); }
    if (tab !== 'All') list = list.filter((o) => o.status === tab);
    list = [...list];
    if (sort === 'newest') list.sort((a, b) => orderDate(b) - orderDate(a));
    else if (sort === 'oldest') list.sort((a, b) => orderDate(a) - orderDate(b));
    else if (sort === 'high') list.sort((a, b) => (b.total ?? 0) - (a.total ?? 0));
    else if (sort === 'low') list.sort((a, b) => (a.total ?? 0) - (b.total ?? 0));
    return list;
  }, [orders, tab, sort, range]);

  const countFor = (status) => (status === 'All' ? orders.length : orders.filter((o) => o.status === status).length);

  const now = new Date();
  const thisMonthCount = useMemo(() => orders.filter((o) => {
    const d = orderDate(o);
    return !o.unpaid && d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear();
  }).length, [orders]);

  const groups = useMemo(() => {
    const out = [];
    let current = null;
    for (const o of filtered) {
      const key = monthKey(orderDate(o));
      if (key !== current?.key) {
        current = { key, header: true, count: 0, total: 0 };
        out.push(current);
      }
      current.count += 1;
      current.total += o.unpaid ? 0 : o.total ?? 0;
      out.push(o);
    }
    return out;
  }, [filtered]);

  const exportCsv = () => {
    const rows = [
      ['Order', 'Customer', 'Mobile', 'Delivery', 'Items', 'Amount', 'Status', 'Placed at'],
      ...filtered.map((o) => [o.id, o.customerName, o.mobile, o.deliveryType, o.items?.reduce((n, i) => n + i.qty, 0) ?? 0, o.total ?? 0, o.status, o.placedAt]),
    ];
    const csv = rows.map((r) => r.map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`).join(',')).join('\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
    const a = document.createElement('a');
    a.href = url; a.download = `nesswa-orders-${Date.now()}.csv`; a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <>
      <AdminPageHead title="Orders" sub={`${thisMonthCount} orders this month · ${formatToday(now)}`}>
        <Link to="/admin/orders/new" className={styles.ctaBtn}><PlusIcon width={16} height={16} color="var(--brand-yellow)" />New order</Link>
      </AdminPageHead>

      <div className={styles.ordersFiltersRow}>
        <div className={`${styles.statusTabs} ${styles.desktopOnly}`}>
          {['All', AWAITING_PAYMENT, ...STATUSES].map((s) => (
            <button key={s} type="button" className={`${styles.statusTab} ${tab === s ? styles.statusTabActive : ''}`} onClick={() => setTab(s)}>
              {statusLabel(s, { admin: true })} <span className={styles.statusTabCount}>{countFor(s)}</span>
            </button>
          ))}
        </div>
        {/* Mobile: the same status filter as a dropdown (the tabs above are hidden there). */}
        <FilterDropdown
          label="Status"
          value={tab}
          onChange={setTab}
          options={['All', AWAITING_PAYMENT, ...STATUSES].map((s) => ({ value: s, label: statusLabel(s, { admin: true }), count: countFor(s) }))}
        />
        <div className={`${styles.ordersFilterTools} ${styles.toolsOneRow}`}>
          <Select variant="pill" ariaLabel="Sort orders" icon={<SortIcon width={14} height={14} />} value={sort} onChange={setSort}
            options={Object.entries(SORTS).map(([v, l]) => ({ value: v, label: l }))} />
          <Select variant="pill" ariaLabel="Date range" icon={<CalendarIcon width={14} height={14} />} value={range} onChange={setRange}
            options={Object.entries(RANGES).map(([v, l]) => ({ value: Number(v), label: l }))} />
          <button type="button" className={styles.exportBtn} aria-label="Export CSV" onClick={exportCsv}><DownloadIcon width={16} height={16} /></button>
        </div>
      </div>

      {result && (
        <p className={`${styles.orderNote} ${result.error ? styles.orderNoteBad : ''}`} role="status">
          {result.error ?? `Order #${result.order.id} is now ${statusLabel(result.order.status, { pickup: result.order.deliveryType === 'Store pickup', admin: true })}. ${emailNote(result)}`}
        </p>
      )}

      <div className={styles.panel}>
        <div className={styles.tableWrap}>
          <table className={styles.table}>
            <tbody>
              {groups.map((row) => {
                if (row.header) {
                  return (
                    <Fragment key={`g-${row.key}`}>
                      <tr className={styles.groupRow}>
                        <td colSpan={8}>{row.key.toUpperCase()} · {row.count} order{row.count === 1 ? '' : 's'} · {inr(row.total)}</td>
                      </tr>
                      <tr className={styles.headRow}><th>Order</th><th>Customer</th><th>Products</th><th>Delivery</th><th>Items</th><th>Amount</th><th>Status</th><th></th></tr>
                    </Fragment>
                  );
                }
                const o = row;
                const pcs = o.items?.reduce((n, i) => n + i.qty, 0) ?? 0;
                const first = o.items?.[0];
                const more = (o.items?.length ?? 1) - 1;
                const pickup = o.deliveryType === 'Store pickup';
                const [datePart, ...rest] = String(o.placedAt ?? '').split(', ');
                const timePart = rest.join(', ');
                return (
                  <tr key={o.id} className={styles.clickRow} onClick={() => navigate(`/admin/orders/${o.id}`)}>
                    <td>
                      <Link to={`/admin/orders/${o.id}`}><strong>#{o.id}</strong></Link>
                      <div className={styles.pageSub}>{datePart}</div>
                      <div className={styles.pageSub} style={{ marginTop: 2 }}>{timePart}</div>
                    </td>
                    <td data-label="Customer">{o.customerName}<div className={styles.pageSub} style={{ whiteSpace: 'nowrap' }}>{o.mobile}</div></td>
                    <td data-label="Products">
                      <div className={styles.cellMain}>
                        <span className={styles.thumbSm}>{photoOf(first) && <img src={photoOf(first)} alt="" width="40" height="40" loading="lazy" decoding="async" onError={(e) => { e.currentTarget.remove(); }} />}</span>
                        <div>
                          <div>{first?.name ?? '—'}</div>
                          {more > 0 && <div className={styles.pageSub}>+{more} more</div>}
                        </div>
                      </div>
                    </td>
                    <td data-label="Delivery">{o.deliveryType}<div className={styles.pageSub}>{pickup ? 'Pickup' : cityOf(o)}</div></td>
                    <td data-label="Items">{pcs}</td>
                    <td data-label="Amount">{inr(o.total ?? 0)}</td>
                    <td data-label="Status"><span className={`${styles.statusPill} ${statusClass(o.status, styles)}`}>{statusLabel(o.status, { pickup, admin: true })}</span></td>
                    <td className={`${styles.cellActions} ${styles.orderActions}`} onClick={(e) => e.stopPropagation()}>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 8 }}>
                        <OrderNextStep order={o} onDone={setResult} />
                        <RowMenu order={o} onDone={setResult} />
                      </div>
                    </td>
                  </tr>
                );
              })}
              {!loading && filtered.length === 0 && <tr><td colSpan={8} className={styles.empty}>No orders match.</td></tr>}
            </tbody>
          </table>
        </div>

        {filtered.length > 0 && (
          <p className={styles.tableFoot}>Showing {filtered.length} of {orders.length} orders</p>
        )}
      </div>

      {creating && (
        <NewOrderDrawer
          onClose={() => go('/admin/orders', { replace: true })}
          onCreated={(order) => go(`/admin/orders/${order.id}`, { replace: true })}
        />
      )}
    </>
  );
}
