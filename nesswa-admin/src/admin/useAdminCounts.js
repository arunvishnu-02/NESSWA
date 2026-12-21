import { useEffect, useState } from 'react';
import { supabase } from '../supabase';

// Sidebar badge counts. Fetched once per admin session (not live) — cheap count queries,
// refreshed on full page reloads. Good enough for a back-office badge, not a ticker.
export default function useAdminCounts() {
  const [counts, setCounts] = useState({ activeOrders: 0, lowStock: 0 });

  useEffect(() => {
    let alive = true;
    (async () => {
      const orders = await supabase.from('orders').select('doc_id', { count: 'exact', head: true })
        .in('status', ['Awaiting payment', 'Processing', 'Accepted', 'Shipped']);
      if (!alive) return;
      setCounts((c) => ({ ...c, activeOrders: orders.count ?? 0 }));
    })().catch(() => {});
    return () => { alive = false; };
  }, []);

  return counts;
}
