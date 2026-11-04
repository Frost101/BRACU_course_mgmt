'use client';

import { Monitor, Moon, Sun } from 'lucide-react';
import { useLayoutEffect, useSyncExternalStore } from 'react';
import { IconButton } from '@/components/ui/icon-button';
import {
  applyTheme,
  readThemePreference,
  setThemePreference,
  subscribeThemePreference,
  type ThemePreference,
} from '@/components/ui/theme';

const NEXT_THEME: Record<ThemePreference, ThemePreference> = { light: 'dark', dark: 'system', system: 'light' };
const NAMES: Record<ThemePreference, string> = { light: 'Light', dark: 'Dark', system: 'System' };
const ICONS: Record<ThemePreference, typeof Sun> = { light: Sun, dark: Moon, system: Monitor };

function useThemePreference(): ThemePreference {
  return useSyncExternalStore(subscribeThemePreference, readThemePreference, () => 'system');
}

/**
 * Mounted once in the root layout. Re-applies the saved theme after React clears <html> attributes
 * in development, and follows the operating system while the preference is "system".
 */
export function ThemeSync() {
  const preference = useThemePreference();

  useLayoutEffect(() => {
    applyTheme(preference);
    if (preference !== 'system') return;
    const query = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => applyTheme('system');
    query.addEventListener('change', onChange);
    return () => query.removeEventListener('change', onChange);
  }, [preference]);

  return null;
}

/** Cycles light, dark, system. */
export function ThemeToggle({ className }: { className?: string }) {
  const preference = useThemePreference();
  const next = NEXT_THEME[preference];
  const Icon = ICONS[preference];
  return (
    <IconButton
      label={`Theme: ${NAMES[preference].toLowerCase()}. Switch to ${NAMES[next].toLowerCase()}.`}
      icon={<Icon aria-hidden="true" />}
      onClick={() => setThemePreference(next)}
      className={className}
      data-print-hide=""
    />
  );
}
