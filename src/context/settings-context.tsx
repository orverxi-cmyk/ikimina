'use client';
/**
 * @fileOverview SettingsContext — the single source of truth for system-wide
 * financial policy settings on the client.
 *
 * ARCHITECTURE CONTRACT:
 *  - Settings are fetched ONCE via the `getSystemSettings` Cloud Function.
 *  - NO page or component may read `settings/financials` from Firestore directly.
 *  - After an admin updates settings (via `updateFinancialSettings`), call
 *    `refreshSettings()` from this context to re-fetch from the function.
 */

import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { useUser } from '@/firebase/auth/use-user';
import { getSystemSettingsAction, DEFAULT_SETTINGS, type SystemSettings } from '@/lib/finance-client';

type SettingsContextValue = {
  settings: SystemSettings;
  loading: boolean;
  /** Re-fetches settings from the Cloud Function — call after a successful settings update. */
  refreshSettings: () => Promise<void>;
};

const SettingsContext = createContext<SettingsContextValue>({
  settings: DEFAULT_SETTINGS,
  loading: true,
  refreshSettings: async () => {},
});

const SETTINGS_CACHE_KEY = 'ikimina_system_settings';

function hexToHslString(hex: string): string | null {
  const clean = hex.replace('#', '').trim();
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return null;
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  let h = 0;
  let s = 0;
  const l = (max + min) / 2;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case r: h = (g - b) / d + (g < b ? 6 : 0); break;
      case g: h = (b - r) / d + 2; break;
      case b: h = (r - g) / d + 4; break;
    }
    h /= 6;
  }
  return `${Math.round(h * 360)} ${Math.round(s * 100)}% ${Math.round(l * 100)}%`;
}

export function SettingsProvider({ children }: { children: React.ReactNode }) {
  const { user, loading: authLoading } = useUser();
  const [settings, setSettings] = useState<SystemSettings>(DEFAULT_SETTINGS);
  const [loading, setLoading] = useState(true);

  // Safely hydrate cached settings on client mount after initial SSR render
  useEffect(() => {
    try {
      const cached = localStorage.getItem(SETTINGS_CACHE_KEY);
      if (cached) {
        setSettings({ ...DEFAULT_SETTINGS, ...JSON.parse(cached) });
      }
    } catch (e) {}
  }, []);

  const fetchSettings = useCallback(async () => {
    // Only call the Cloud Function when authenticated.
    // Unauthenticated visitors (e.g. on /login) use cached or default branding to avoid 401.
    if (!user) {
      if (typeof window !== 'undefined') {
        try {
          const cached = localStorage.getItem(SETTINGS_CACHE_KEY);
          if (cached) setSettings({ ...DEFAULT_SETTINGS, ...JSON.parse(cached) });
        } catch (e) {}
      }
      setLoading(false);
      return;
    }

    setLoading(true);
    try {
      const data = await getSystemSettingsAction();
      setSettings(data);
      if (typeof window !== 'undefined') {
        try {
          localStorage.setItem(SETTINGS_CACHE_KEY, JSON.stringify(data));
        } catch (e) {}
      }
    } catch (err) {
      console.warn('SettingsProvider: failed to load settings from cloud function', err);
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    if (!authLoading) {
      fetchSettings();
    }
  }, [fetchSettings, authLoading]);

  // Apply custom theme colors, radius, sidebar surface, and font preset
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const root = document.documentElement;
    const primaryHsl = hexToHslString(settings.primaryColor || '#2563eb');
    if (primaryHsl) {
      root.style.setProperty('--primary', primaryHsl);
      root.style.setProperty('--ring', primaryHsl);
    }
    const accentHsl = hexToHslString(settings.accentColor || '#16a34a');
    if (accentHsl) {
      root.style.setProperty('--accent-brand', accentHsl);
    }
    root.style.setProperty('--radius', settings.borderRadius || '10px');
    root.setAttribute('data-sidebar-theme', settings.sidebarTheme || 'light');

    const fontMap: Record<string, string> = {
      sans: 'ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
      geometric: '"Plus Jakarta Sans", "Outfit", "DM Sans", ui-sans-serif, system-ui, sans-serif',
      institutional: 'Georgia, "Times New Roman", Cambria, ui-serif, serif',
    };
    document.body.style.fontFamily = fontMap[settings.fontFamily || 'sans'] || fontMap.sans;
  }, [settings.primaryColor, settings.accentColor, settings.borderRadius, settings.sidebarTheme, settings.fontFamily]);

  return (
    <SettingsContext.Provider value={{ settings, loading, refreshSettings: fetchSettings }}>
      {children}
    </SettingsContext.Provider>
  );
}

/**
 * Returns the current system settings and a `refreshSettings` function.
 *
 * @example
 * const { settings, loading } = useSettings();
 * const currency = settings.currency; // 'RWF' | 'USD'
 */
export function useSettings() {
  return useContext(SettingsContext);
}
