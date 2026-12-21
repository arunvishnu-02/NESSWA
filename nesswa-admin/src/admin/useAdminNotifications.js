import { useMemo } from 'react';
import { useLiveRows } from '../services/db';
import useAdminProducts from './useAdminProducts';

const LOW_STOCK_MAX = 5;
const MAX_ITEMS = 8;

// Feeds the bell in AdminPageHead: online orders whose payment needs checking in Razorpay, orders
// still waiting to be processed, replacement requests, and products running low on stock — the
// things a day-to-day admin would actually want a heads-up about, each linking straight to where
// it's handled.
export default function useAdminNotifications() {
  const { rows: orderRows, loading: ordersLoading } = useLiveRows('orders', { column: 'created_at', ascending: false });
  const { products, loading: productsLoading } = useAdminProducts();

  const items = useMemo(() => {
    const unpaid = orderRows
      .filter((r) => r.status === 'Awaiting payment' && r.data?.paymentRef?.paymentId)
      .map((r) => ({ id: `pay-${r.doc_id}`, text: `Order ${r.id} paid online — check it in Razorpay`, to: `/admin/orders/${r.id}`, at: r.created_at }));

    const processing = orderRows
      .filter((r) => r.status === 'Processing')
      .map((r) => ({ id: `order-${r.doc_id}`, text: `New order ${r.id} — accept it`, to: `/admin/orders/${r.id}`, at: r.created_at }));

    const exchanges = orderRows
      .filter((r) => r.data?.exchangeRequest && !r.data.exchange)
      .map((r) => ({ id: `ex-${r.doc_id}`, text: `Replacement request for order ${r.id}`, to: `/admin/orders/${r.id}`, at: r.data.exchangeRequest.at }));

    const lowStock = products
      .filter((p) => Object.values(p.stock ?? {}).some((q) => q > 0 && q <= LOW_STOCK_MAX))
      .map((p) => ({ id: `stock-${p.id}`, text: `${p.name} is low on stock`, to: '/admin/inventory', at: p.createdAt }));

    return [...unpaid, ...processing, ...exchanges, ...lowStock]
      .sort((a, b) => new Date(b.at ?? 0) - new Date(a.at ?? 0))
      .slice(0, MAX_ITEMS);
  }, [orderRows, products]);

  return { items, loading: ordersLoading || productsLoading };
}
