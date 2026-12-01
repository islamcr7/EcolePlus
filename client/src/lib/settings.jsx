import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api } from './api.js';

// Paramètres de l'école (fonctionnalités activées), chargés une fois après la connexion.
const DEFAULTS = { grades_enabled: true };
const SettingsContext = createContext({ settings: DEFAULTS, ready: true, update: async () => {} });

export function SettingsProvider({ children }) {
  const [settings, setSettings] = useState(DEFAULTS);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    api
      .get('/settings')
      .then((s) => setSettings({ ...DEFAULTS, ...s }))
      .catch(() => {})
      .finally(() => setReady(true));
  }, []);

  const update = useCallback(async (patch) => {
    const s = await api.put('/settings', patch);
    setSettings({ ...DEFAULTS, ...s });
    return s;
  }, []);

  return <SettingsContext.Provider value={{ settings, ready, update }}>{children}</SettingsContext.Provider>;
}

export const useSettings = () => useContext(SettingsContext);

/** Chemins de pages liés à une fonctionnalité désactivable. */
export const FEATURE_PATHS = { '/grades': 'grades_enabled', '/creche': 'creche_enabled' };
