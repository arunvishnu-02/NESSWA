import { useEffect, useState } from 'react';
import { supabase } from '../supabase';
import { SETTINGS_KEY, saveStoreSettings } from '../services/db';
import { STORE as DEFAULTS } from '../config';

// Admin read/write for the live pricing settings row (see context/SettingsContext for the
// public, read-only version the storefront consumes).
export default function useStoreSettings() {
  const [settings, setSettings] = useState(null);

  useEffect(() => {
    let alive = true;
    const load = async () => {
      const { data } = await supabase.from('settings').select('value').eq('key', SETTINGS_KEY).maybeSingle();
      if (alive) setSettings({ ...DEFAULTS, ...(data?.value ?? {}) });
    };
    load();
    const channel = supabase
      .channel(`live:settings-admin:${Math.random().toString(36).slice(2)}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'settings' }, load)
      .subscribe();
    const onChanged = (e) => { if (e.detail === 'settings') load(); };
    window.addEventListener('nesswa:changed', onChanged);
    return () => { alive = false; supabase.removeChannel(channel); window.removeEventListener('nesswa:changed', onChanged); };
  }, []);

  return { settings, loading: settings === null, save: saveStoreSettings };
}
