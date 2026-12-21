import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { supabase } from '../supabase';
import { SETTINGS_KEY } from '../services/db';
import { STORE as STORE_DEFAULTS } from '../config';

const SettingsContext = createContext(null);

// Live pricing (free-delivery minimum, delivery fee, exchange window) from Supabase
// (settings/store), editable at /admin/settings. Falls back to the defaults in config.js until
// the row loads (or if it has never been saved).
// Contact info (phone/address/email) stays static in config.js — see README.
export function SettingsProvider({ children }) {
  const [live, setLive] = useState(null);

  useEffect(() => {
    let alive = true;
    const load = async () => {
      const { data } = await supabase.from('settings').select('value').eq('key', SETTINGS_KEY).maybeSingle();
      if (alive) setLive(data?.value ?? {});
    };
    load();
    const channel = supabase
      .channel(`live:settings:${Math.random().toString(36).slice(2)}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'settings' }, load)
      .subscribe();
    const onChanged = (e) => { if (e.detail === 'settings') load(); };
    window.addEventListener('nesswa:changed', onChanged);
    return () => { alive = false; supabase.removeChannel(channel); window.removeEventListener('nesswa:changed', onChanged); };
  }, []);

  const settings = useMemo(() => ({ ...STORE_DEFAULTS, ...live }), [live]);

  return <SettingsContext.Provider value={settings}>{children}</SettingsContext.Provider>;
}

export const useSettings = () => useContext(SettingsContext);
