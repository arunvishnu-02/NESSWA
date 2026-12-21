import { useEffect, useState } from 'react';
import { supabase } from '../supabase';
import { useAuth } from '../context/AuthContext';

// Whether the signed-in user has a row in `admins`. The table's select policy only returns rows
// to admins, so a shopper reading it simply gets nothing back — which is the answer.
// One flat admin role: every admin can see and do everything under /admin.
export default function useAdmin() {
  const { user, authLoading } = useAuth();
  const [admin, setAdmin] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (authLoading) return undefined;
    if (!user) { setAdmin(null); setLoading(false); return undefined; }

    let alive = true;
    setLoading(true);
    const load = async () => {
      const { data } = await supabase.from('admins').select('*').eq('id', user.uid).maybeSingle();
      if (!alive) return;
      setAdmin(data ?? null);
      setLoading(false);
    };
    load();

    const channel = supabase
      .channel(`live:admins:${Math.random().toString(36).slice(2)}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'admins' }, load)
      .subscribe();
    return () => { alive = false; supabase.removeChannel(channel); };
  }, [user, authLoading]);

  // Rows from before supabase/staff-role.sql have no role and are full admins.
  const role = admin ? (admin.role ?? 'admin') : null;
  return { isAdmin: role === 'admin', isStaff: role === 'staff', role, admin, loading: authLoading || loading };
}
