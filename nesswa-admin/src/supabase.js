import { createClient } from '@supabase/supabase-js';

// The Supabase address and public key are read when the page opens, from the website's own
// assets/js/settings.js (loaded by index.html before this app). That way the shop owner sets them
// once, in one file, for both the website and the dashboard, and the dashboard never needs
// rebuilding when they change. A .env file (VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY) still
// works for local development.
const site = typeof window !== 'undefined' ? window.NESSWA_SETTINGS ?? {} : {};
const url = site.supabaseUrl || import.meta.env.VITE_SUPABASE_URL;
const anonKey = site.supabaseKey || import.meta.env.VITE_SUPABASE_ANON_KEY;

export const supabaseConfigured = Boolean(url && anonKey);

if (!supabaseConfigured) {
  console.error('[supabase] Missing config. Fill in supabaseUrl and supabaseKey in assets/js/settings.js (see DASHBOARD-SETUP.txt).');
}

// The public key is safe in the browser: every table it can reach is guarded by the row-level
// security rules in supabase/nesswa-setup.sql.
export const supabase = createClient(url || 'http://localhost:54321', anonKey || 'missing-anon-key', {
  auth: { persistSession: true, autoRefreshToken: true },
});

export const PRODUCT_BUCKET = 'product-images';
