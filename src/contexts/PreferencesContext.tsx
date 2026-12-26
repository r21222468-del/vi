import React, { createContext, useContext, useEffect, useState } from 'react';

export type TableDensity = 'comfortable' | 'compact';

const STORAGE_KEY = 'medtravel_table_density';

interface PreferencesContextValue {
  density: TableDensity;
  setDensity: (density: TableDensity) => void;
  toggleDensity: () => void;
}

const PreferencesContext = createContext<PreferencesContextValue | null>(null);

export function PreferencesProvider({ children }: { children: React.ReactNode }) {
  const [density, setDensityState] = useState<TableDensity>(() => {
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY);
      return saved === 'compact' ? 'compact' : 'comfortable';
    } catch {
      return 'comfortable';
    }
  });

  useEffect(() => {
    document.documentElement.setAttribute('data-density', density);
    try {
      window.localStorage.setItem(STORAGE_KEY, density);
    } catch {
      // Ignore storage errors in restricted environments
    }
  }, [density]);

  const setDensity = (next: TableDensity) => setDensityState(next);
  const toggleDensity = () => setDensityState((prev) => (prev === 'comfortable' ? 'compact' : 'comfortable'));

  return (
    <PreferencesContext.Provider value={{ density, setDensity, toggleDensity }}>
      {children}
    </PreferencesContext.Provider>
  );
}

export function usePreferences(): PreferencesContextValue {
  const ctx = useContext(PreferencesContext);
  if (!ctx) throw new Error('usePreferences must be used inside PreferencesProvider');
  return ctx;
}
