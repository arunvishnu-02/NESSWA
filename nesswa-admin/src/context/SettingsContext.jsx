import { createContext, useContext, useMemo } from 'react';
import { SETTINGS_KEY, useLiveRows } from '../services/db';
import { STORE as STORE_DEFAULTS } from '../config';

const SettingsContext = createContext(null);

// The store settings row (shipping, payments, contact details…), from the shared copy of the
// `settings` table, editable at /admin/settings. Falls back to the defaults in config.js until the
// row has loaded (or if it has never been saved).
export function SettingsProvider({ children }) {
  const { rows } = useLiveRows('settings', { order: false });
  const settings = useMemo(
    () => ({ ...STORE_DEFAULTS, ...(rows.find((r) => r.key === SETTINGS_KEY)?.value ?? {}) }),
    [rows],
  );
  return <SettingsContext.Provider value={settings}>{children}</SettingsContext.Provider>;
}

export const useSettings = () => useContext(SettingsContext);
