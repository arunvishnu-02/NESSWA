import { useLiveRows } from '../services/db';
import { useAuth } from '../context/AuthContext';

// Whether the signed-in user has a row in `admins`. The table's select policy only returns rows
// to admins, so a shopper reading it simply gets nothing back — which is the answer.
// One flat admin role: every admin can see and do everything under /admin.
//
// It reads the shared copy of the `admins` table (started early, in parallel with the dashboard's
// other data), so asking "who is the admin" from several places costs one request, not one each.
export default function useAdmin() {
  const { user, authLoading } = useAuth();
  const { rows, loading: rowsLoading } = useLiveRows('admins', { order: false, enabled: Boolean(user) });
  const admin = user ? rows.find((r) => r.id === user.uid) ?? null : null;
  // Rows from before supabase/staff-role.sql have no role and are full admins.
  const role = admin ? (admin.role ?? 'admin') : null;
  return { isAdmin: role === 'admin', isStaff: role === 'staff', role, admin, loading: authLoading || (Boolean(user) && rowsLoading) };
}
