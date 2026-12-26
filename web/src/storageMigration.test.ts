import { afterEach, describe, expect, it } from 'vitest';
import { getThemePreference, themeStorageKey } from './design/theme';
import { legacyStoragePrefix, migrateLegacyStorage, storagePrefix } from './storageMigration';
import { loadNotation } from './ui/plant/monitorData';
import { loadTabs, tabsStorageKey } from './ui/plant/tabs';

afterEach(() => {
  window.localStorage.clear();
});

// Critério da Etapa N: preferências gravadas no navegador com o prefixo antigo continuam valendo.
describe('migração das chaves do navegador para o nome novo (D60)', () => {
  it('as chaves do site usam o prefixo novo', () => {
    expect(storagePrefix).toBe('instrumenta');
    expect(themeStorageKey).toBe('instrumenta:theme');
    expect(tabsStorageKey('p1')).toBe('instrumenta:tabs:p1');
  });

  it('tema, notação de endereço e abas gravados com o prefixo antigo continuam valendo', () => {
    const storage = window.localStorage;
    storage.setItem(`${legacyStoragePrefix}:theme`, 'dark');
    storage.setItem(`${legacyStoragePrefix}.addressNotation`, 'classic');
    storage.setItem(
      `${legacyStoragePrefix}:tabs:p1`,
      JSON.stringify(['process', 'log', 'monitor']),
    );

    expect(getThemePreference()).toBe('system');
    expect(loadNotation()).toBe('base0');

    expect(migrateLegacyStorage()).toBe(3);

    expect(getThemePreference()).toBe('dark');
    expect(loadNotation()).toBe('classic');
    expect(loadTabs('p1')).toEqual(['process', 'log', 'monitor']);
    expect(storage.getItem(`${legacyStoragePrefix}:theme`)).toBeNull();
    expect(storage.getItem(`${legacyStoragePrefix}.addressNotation`)).toBeNull();
    expect(storage.getItem(`${legacyStoragePrefix}:tabs:p1`)).toBeNull();
  });

  it('a chave nova já gravada vale sobre a antiga, que só sai', () => {
    const storage = window.localStorage;
    storage.setItem(themeStorageKey, 'light');
    storage.setItem(`${legacyStoragePrefix}:theme`, 'dark');

    expect(migrateLegacyStorage()).toBe(0);

    expect(getThemePreference()).toBe('light');
    expect(storage.getItem(`${legacyStoragePrefix}:theme`)).toBeNull();
  });

  it('não mexe em chaves de outros sites nem em nomes só parecidos, e repetir não muda nada', () => {
    const storage = window.localStorage;
    storage.setItem('outro:theme', 'dark');
    storage.setItem(`${legacyStoragePrefix}Extra`, 'x');
    storage.setItem(`${legacyStoragePrefix}.addressNotation`, 'classic');

    expect(migrateLegacyStorage()).toBe(1);
    expect(migrateLegacyStorage()).toBe(0);

    expect(storage.getItem('outro:theme')).toBe('dark');
    expect(storage.getItem(`${legacyStoragePrefix}Extra`)).toBe('x');
    expect(storage.getItem('instrumenta.addressNotation')).toBe('classic');
  });

  it('sem armazenamento disponível, não quebra a página', () => {
    const blocked = {
      get length(): number {
        throw new Error('bloqueado');
      },
    } as unknown as Storage;

    expect(migrateLegacyStorage(blocked)).toBe(0);
  });
});
