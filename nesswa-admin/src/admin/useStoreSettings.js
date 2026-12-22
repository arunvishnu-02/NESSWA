import { useMemo } from 'react';
import { SETTINGS_KEY, saveStoreSettings, useLiveRows } from '../services/db';
import { STORE as DEFAULTS } from '../config';

// Admin read/write for the live store settings row. Reads the shared copy of the `settings` table,
// so it costs no extra request (context/SettingsContext reads the same one).
export default function useStoreSettings() {
  const { rows, loading } = useLiveRows('settings', { order: false });
  const settings = useMemo(
    () => (loading ? null : { ...DEFAULTS, ...(rows.find((r) => r.key === SETTINGS_KEY)?.value ?? {}) }),
    [rows, loading],
  );
  return { settings, loading: settings === null, save: saveStoreSettings };
}
