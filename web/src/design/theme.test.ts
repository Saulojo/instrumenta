import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  applyTheme,
  getThemePreference,
  resolvedTheme,
  setThemePreference,
  themeStorageKey,
  useTheme,
} from './theme';

function mockSystemDark(dark: boolean) {
  vi.stubGlobal(
    'matchMedia',
    vi.fn((query: string) => ({
      matches: dark && query.includes('dark'),
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    })),
  );
}

afterEach(() => {
  window.localStorage.clear();
  document.documentElement.removeAttribute('data-theme');
  vi.unstubAllGlobals();
});

describe('tema', () => {
  it('sem escolha, segue o sistema e não põe data-theme', () => {
    mockSystemDark(true);
    expect(getThemePreference()).toBe('system');
    expect(resolvedTheme()).toBe('dark');
    applyTheme();
    expect(document.documentElement.hasAttribute('data-theme')).toBe(false);
  });

  it('a escolha explícita vale sobre o sistema e fica guardada', () => {
    mockSystemDark(true);
    setThemePreference('light');
    expect(window.localStorage.getItem(themeStorageKey)).toBe('light');
    expect(document.documentElement.getAttribute('data-theme')).toBe('light');
    expect(resolvedTheme()).toBe('light');
  });

  it('voltar ao sistema apaga a escolha', () => {
    mockSystemDark(false);
    setThemePreference('dark');
    setThemePreference('system');
    expect(window.localStorage.getItem(themeStorageKey)).toBeNull();
    expect(document.documentElement.hasAttribute('data-theme')).toBe(false);
  });

  it('ignora valor desconhecido guardado', () => {
    window.localStorage.setItem(themeStorageKey, 'roxo');
    expect(getThemePreference()).toBe('system');
  });

  it('useTheme acompanha a escolha', () => {
    mockSystemDark(false);
    const { result } = renderHook(() => useTheme());
    expect(result.current).toEqual({ preference: 'system', theme: 'light' });
    act(() => setThemePreference('dark'));
    expect(result.current).toEqual({ preference: 'dark', theme: 'dark' });
  });
});
