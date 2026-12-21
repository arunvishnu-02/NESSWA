import { useMemo } from 'react';
import { rowToOrder, useLiveRows } from '../services/db';

// All orders, live, newest first. Fine at this store's volume — see README if that changes.
export default function useAdminOrders() {
  const { rows, loading } = useLiveRows('orders', { column: 'created_at', ascending: false });
  const orders = useMemo(() => rows.map(rowToOrder), [rows]);
  return { orders, loading };
}
