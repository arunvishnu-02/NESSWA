import { useMemo } from 'react';
import { useLiveRows } from '../services/db';

const ACTIVE = ['Awaiting payment', 'Processing', 'Accepted', 'Shipped'];

// Sidebar badge counts, worked out from the shared copy of the orders. No request of their own, and
// they stay right as orders change.
export default function useAdminCounts() {
  const { rows } = useLiveRows('orders', { column: 'created_at', ascending: false });
  return useMemo(() => ({ activeOrders: rows.filter((o) => ACTIVE.includes(o.status)).length, lowStock: 0 }), [rows]);
}
