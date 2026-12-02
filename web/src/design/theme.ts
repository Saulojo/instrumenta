import { useSyncExternalStore } from 'react';

/**
 * Tema da interface (D48): claro, escuro ou o do sistema (padrão). A escolha fica neste navegador
 * (localStorage) e vira o atributo data-theme no <html>, que tokens.css usa; sem escolha, o atributo sai e
 * vale o prefers-color-scheme do sistema.
 */
export type ThemePreference = 'system' | 'light' | 'dark';
export type Theme = 'light' | 'dark';

export const themeStorageKey = 'industrialsim:theme';
const changeEvent = 'industrialsim:theme';
const darkQuery = '(prefers-color-scheme: dark)';

function isPreference(value: unknown): value is ThemePreference {
  return value === 'system' || value === 'light' || value === 'dark';
}

export function getThemePreference(): ThemePreference {
  try {
    const stored = window.localStorage.getItem(themeStorageKey);
    return isPreference(stored) ? stored : 'system';
  } catch {
    return 'system';
  }
}

function systemTheme(): Theme {
  return typeof window.matchMedia === 'function' && window.matchMedia(darkQuery).matches
    ? 'dark'
    : 'light';
}

/** Tema que vale agora, resolvendo "system" pelo sistema. */
export function resolvedTheme(preference = getThemePreference()): Theme {
  return preference === 'system' ? systemTheme() : preference;
}

/** Aplica a preferência guardada ao <html>. Chamar antes do primeiro render, para não piscar. */
export function applyTheme(preference = getThemePreference()): void {
  const root = document.documentElement;
  if (preference === 'system') {
    root.removeAttribute('data-theme');
  } else {
    root.setAttribute('data-theme', preference);
  }
}

export function setThemePreference(preference: ThemePreference): void {
  try {
    if (preference === 'system') {
      window.localStorage.removeItem(themeStorageKey);
    } else {
      window.localStorage.setItem(themeStorageKey, preference);
    }
  } catch {
    // Sem localStorage (modo privado restrito): a escolha vale só nesta página.
  }
  applyTheme(preference);
  window.dispatchEvent(new Event(changeEvent));
}

function subscribe(listener: () => void): () => void {
  const media = typeof window.matchMedia === 'function' ? window.matchMedia(darkQuery) : null;
  window.addEventListener(changeEvent, listener);
  window.addEventListener('storage', listener);
  media?.addEventListener('change', listener);
  return () => {
    window.removeEventListener(changeEvent, listener);
    window.removeEventListener('storage', listener);
    media?.removeEventListener('change', listener);
  };
}

/** Preferência e tema em uso, atualizados quando a pessoa escolhe ou o sistema muda. */
export function useTheme(): { preference: ThemePreference; theme: Theme } {
  const preference = useSyncExternalStore(subscribe, getThemePreference);
  const theme = useSyncExternalStore(subscribe, () => resolvedTheme(preference));
  return { preference, theme };
}
