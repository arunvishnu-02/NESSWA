import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { supabase } from '../supabase';
import { clearRows, prefetchAdminData } from '../services/db';

const AuthContext = createContext(null);

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const monthYear = (d = new Date()) => `${MONTHS[d.getMonth()]} ${d.getFullYear()}`;

// Supabase returns human-readable messages, but these are the ones worth rewording for shoppers.
const authMessage = (err) => {
  const raw = err?.message ?? '';
  if (/invalid login credentials/i.test(raw)) return 'Incorrect email or password.';
  if (/email not confirmed/i.test(raw)) return 'Please confirm your email address first — check your inbox.';
  if (/already registered|already been registered/i.test(raw)) return 'An account already exists with that email.';
  if (/password should be at least/i.test(raw)) return 'Password must be at least 8 characters.';
  if (/unable to validate email|invalid email/i.test(raw)) return 'Enter a valid email address.';
  if (/rate limit|too many/i.test(raw)) return 'Too many attempts. Please wait a moment and try again.';
  return raw || 'Something went wrong. Please try again.';
};

export function AuthProvider({ children }) {
  const [session, setSession] = useState(null);
  // Shopper profiles are not used by the dashboard, so nothing is fetched for them (profile stays empty).
  const [profile, setProfile] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);

  useEffect(() => {
    let alive = true;

    // Signed-in users get the dashboard's data started at once, in parallel with the check that they
    // are an admin (rows come back only for admins), instead of one step after the other.
    // Supabase reports the same session twice at start-up (once from getSession, once as an event):
    // the second report must not look like a change, or everything would start over.
    const begin = (next) => {
      setSession((prev) => (prev?.access_token === next?.access_token && prev?.user?.id === next?.user?.id ? prev : next ?? null));
      if (next?.user) prefetchAdminData(); else clearRows();
    };

    supabase.auth.getSession().then(({ data }) => {
      if (!alive) return;
      begin(data.session);
      setAuthLoading(false);
    });

    const { data: sub } = supabase.auth.onAuthStateChange((_event, next) => begin(next));

    return () => { alive = false; sub.subscription.unsubscribe(); };
  }, []);

  const authUser = session?.user ?? null;

  const user = useMemo(() => {
    // NESSWA admins are created in Supabase (Authentication → Users) and have no shopper profile
    // row, so a signed-in account counts as a user with or without one.
    if (!authUser) return null;
    return { uid: authUser.id, email: authUser.email, ...(profile ?? {}) };
  }, [authUser, profile]);

  const value = useMemo(() => ({
    user,
    authLoading,

    async login(email, password) {
      const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
      return error ? { ok: false, message: authMessage(error) } : { ok: true };
    },

    async register({ name, email, mobile, password }) {
      const { data, error } = await supabase.auth.signUp({
        email: email.trim(),
        password,
        options: { data: { name } },
      });
      if (error) return { ok: false, message: authMessage(error) };
      if (!data.user) return { ok: false, message: 'Could not create that account. Please try again.' };

      const row = { id: data.user.id, name, mobile, since: monthYear() };
      const { error: profileError } = await supabase.from('profiles').insert(row);
      // With "Confirm email" switched on there is no session yet, so the insert is blocked by
      // row-level security until they confirm and sign in — the profile is written on first login.
      if (profileError && data.session) return { ok: false, message: 'Account created, but we could not save your details.' };
      if (data.session) setProfile(row);
      return { ok: true, needsConfirmation: !data.session };
    },

    async forgotPassword(email) {
      await supabase.auth.resetPasswordForEmail(email.trim(), {
        redirectTo: `${window.location.origin}/login`,
      }).catch(() => {
        // Deliberately ignored: the UI always shows the same "check your email" message,
        // so we never reveal whether an account exists for that address.
      });
    },

    async update(patch) {
      if (!authUser) return;
      await supabase.from('profiles').upsert({ id: authUser.id, ...profile, ...patch });
      setProfile((p) => ({ ...p, ...patch }));
    },

    async logout() {
      await supabase.auth.signOut();
    },
  }), [user, authLoading, authUser, profile]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export const useAuth = () => useContext(AuthContext);
