import { describe, expect, it } from 'vitest';
import { masterInfo } from './masterState';
import { parseDecimal } from './InstrumentFaceplate';
import { searchText } from './TabLauncher';
import {
  loadTabs,
  neighborTab,
  normalizeTabs,
  saveTabs,
  tabFromHash,
  tabsStorageKey,
  withoutTab,
  withTab,
} from './tabs';
import { modbus } from '../../net/testData';

describe('abas da planta (D49)', () => {
  it('lê a aba do fragmento; vazio, desconhecido ou antigo vira a aba certa', () => {
    expect(tabFromHash('#monitor')).toBe('monitor');
    expect(tabFromHash('')).toBe('process');
    expect(tabFromHash('#qualquer')).toBe('process');
    expect(tabFromHash('#communication')).toBe('settings');
  });

  it('o que vem do navegador é limpo: Processo primeiro, sem repetidas nem desconhecidas', () => {
    expect(normalizeTabs(['log', 'process', 'log', 'hart', 3, 'monitor'])).toEqual([
      'process',
      'log',
      'monitor',
    ]);
    expect(normalizeTabs('lixo')).toEqual(['process']);
  });

  it('guarda por planta e ignora armazenamento corrompido', () => {
    saveTabs('p1', ['process', 'settings', 'log']);
    expect(window.localStorage.getItem(tabsStorageKey('p1'))).toBe('["settings","log"]');
    expect(loadTabs('p1')).toEqual(['process', 'settings', 'log']);
    expect(loadTabs('p2')).toEqual(['process']);
    window.localStorage.setItem(tabsStorageKey('p3'), '{quebrado');
    expect(loadTabs('p3')).toEqual(['process']);
    window.localStorage.clear();
  });

  it('abre sem repetir, não fecha a Processo e escolhe a vizinha ao fechar', () => {
    expect(withTab(['process', 'log'], 'log')).toEqual(['process', 'log']);
    expect(withTab(['process'], 'log')).toEqual(['process', 'log']);
    expect(withoutTab(['process', 'log'], 'process')).toEqual(['process', 'log']);
    expect(neighborTab(['process', 'log', 'monitor'], 'log')).toBe('monitor');
    expect(neighborTab(['process', 'log', 'monitor'], 'monitor')).toBe('log');
  });
});

describe('detalhes da planta', () => {
  it('lê números com vírgula ou ponto e recusa o resto', () => {
    expect(parseDecimal('0,3')).toBe(0.3);
    expect(parseDecimal(' 1.25 ')).toBe(1.25);
    expect(parseDecimal('-2')).toBe(-2);
    expect(parseDecimal('')).toBeNull();
    expect(parseDecimal('1,2,3')).toBeNull();
    expect(parseDecimal('abc')).toBeNull();
  });

  it('a busca ignora maiúsculas e acentos', () => {
    expect(searchText('Formato Analógico')).toBe('formato analogico');
  });

  it('estado do mestre: conectado, pendente, nenhum ou com erro', () => {
    const connection = {
      id: 1,
      address: '10.0.0.1',
      port: 50000,
      connectedUtc: '2026-11-19T12:00:00Z',
      authorized: true,
    };
    const pending = {
      id: 'a',
      address: '10.0.0.2',
      requestedUtc: '2026-11-19T12:00:00Z',
      expiresUtc: '2026-11-19T12:01:00Z',
      waitingConnections: 1,
    };
    expect(masterInfo(null, false)).toEqual({ state: 'none', address: null });
    expect(masterInfo(modbus({ pendingRequests: [pending] }), false)).toEqual({
      state: 'pending',
      address: '10.0.0.2',
    });
    expect(masterInfo(modbus({ connections: [connection] }), false).state).toBe('connected');
    expect(masterInfo(modbus({ connections: [connection] }), true).state).toBe('error');
    expect(
      masterInfo(modbus({ connections: [{ ...connection, authorized: false }] }), false),
    ).toEqual({ state: 'none', address: null });
  });
});
