import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ToastProvider } from '../../design/components';
import type { IoMapResponse } from '../../net/contracts.generated';
import { logEntry, modbus, monitor, monitorLayout, settings, welcome } from '../../net/testData';
import { IoMapPrintPage } from '../IoMapPrintPage';
import { ConnectionTab } from './ConnectionTab';
import { LogTab, logGroup } from './LogTab';
import { MonitorTab } from './MonitorTab';

beforeEach(() => window.localStorage.clear());
afterEach(() => vi.unstubAllGlobals());

describe('Conexão (T05)', () => {
  function renderConnection(onRevoke = vi.fn(), onOpenSettings = vi.fn()) {
    render(
      <ToastProvider>
        <ConnectionTab
          welcome={welcome}
          modbus={modbus({ authorizedMasters: ['10.0.0.1'] })}
          settings={settings()}
          disabled={false}
          onRevoke={onRevoke}
          onOpenSettings={onOpenSettings}
          onOpenLog={() => {}}
        />
      </ToastProvider>,
    );
  }

  it('os passos do guia trazem o IP, a porta e o Unit ID da planta', () => {
    renderConnection();
    expect(screen.getByTestId('guide-steps')).toHaveTextContent('a porta 15003');
    fireEvent.click(screen.getByTestId('guide-python'));
    expect(screen.getByTestId('guide-steps')).toHaveTextContent('device_id=1');
    expect(screen.getByRole('link', { name: /Guia completo: Python/ })).toHaveAttribute(
      'href',
      '/docs/python',
    );
  });

  it('retirar um mestre pede confirmação; o formato leva a Configurações', () => {
    const onRevoke = vi.fn();
    const onOpenSettings = vi.fn();
    renderConnection(onRevoke, onOpenSettings);
    fireEvent.click(within(screen.getByTestId('master-10.0.0.1')).getByRole('button'));
    expect(onRevoke).not.toHaveBeenCalled();
    fireEvent.click(
      within(screen.getByRole('dialog', { name: 'Retirar a autorização?' })).getByRole('button', {
        name: 'Retirar',
      }),
    );
    expect(onRevoke).toHaveBeenCalledWith('10.0.0.1');

    fireEvent.click(
      screen.getAllByRole('button', { name: 'Mudar em Configurações' })[0] as Element,
    );
    expect(onOpenSettings).toHaveBeenCalled();
  });
});

describe('Monitor (T09)', () => {
  it('a busca filtra as linhas pela tag ou pelo nome', () => {
    render(
      <MonitorTab
        scenarioId="caldeira"
        layout={monitorLayout}
        monitor={monitor()}
        writes={[]}
        paused={false}
        disabled={false}
        onSubscribe={() => {}}
        onForce={() => {}}
        onRelease={() => {}}
      />,
    );
    fireEvent.change(screen.getByTestId('monitor-search'), { target: { value: 'nível' } });
    expect(screen.getByTestId('monitor-input-register-LT-101-analog')).toBeInTheDocument();
    expect(
      screen.queryByTestId('monitor-holding-register-FV-101_command-analog'),
    ).not.toBeInTheDocument();
  });
});

describe('Log (T10)', () => {
  const log = [
    logEntry(1, 'setting-changed', { setting: 'unitId', old: '1', new: '5' }),
    logEntry(2, 'modbus-exception', { address: '10.0.0.5', function: '3', code: '2' }),
    logEntry(3, 'pairing-accepted', { address: '10.0.0.5' }),
  ];

  it('filtra por tipo e marca as exceções com EXCEÇÃO', () => {
    render(<LogTab plantId="p-1" scenarioId="caldeira" log={log} />);
    expect(screen.getAllByTestId('log-entry')).toHaveLength(3);
    expect(screen.getByTestId('log-filter-exceptions')).toHaveTextContent('Exceções Modbus · 1');
    expect(screen.getByTestId('log-export')).toHaveAttribute('href', '/api/plants/p-1/log.csv');
    expect(screen.getByTestId('log')).toHaveTextContent('últimas 1.000 ações');

    fireEvent.click(screen.getByTestId('log-filter-exceptions'));
    expect(screen.getByTestId('log-filter-exceptions')).toHaveAttribute('aria-pressed', 'true');
    const rows = screen.getAllByTestId('log-entry');
    expect(rows).toHaveLength(1);
    expect(rows[0]).toHaveTextContent('EXCEÇÃO');

    fireEvent.click(screen.getByTestId('log-filter-pairing'));
    expect(screen.getAllByTestId('log-entry')[0]).toHaveAttribute('data-kind', 'pairing-accepted');
  });

  it('agrupa os tipos de evento', () => {
    expect(logGroup('connection-closed')).toBe('connections');
    expect(logGroup('master-revoked')).toBe('pairing');
    expect(logGroup('restarted')).toBe('plant');
    expect(logGroup('disturbance-changed')).toBe('plant');
    expect(logGroup('write-conflict')).toBe('connections');
    expect(logGroup('person-joined')).toBe('people');
  });
});

describe('Mapa de I/O (T11)', () => {
  it('mostra o cabeçalho, quem lê e quem escreve, e a nota do formato', async () => {
    const map: IoMapResponse = {
      plantId: 'p',
      scenarioId: 'caldeira',
      format: 'counts27648',
      wordOrder: 'highWordFirst',
      unitId: 1,
      port: 15003,
      rows: [
        {
          area: 'input-register',
          address: 0,
          classicAddress: 30001,
          length: 1,
          signal: 'LT-101',
          kind: 'analog',
          access: 'read',
          dataType: 'INT',
          rawMin: 0,
          rawMax: 27648,
          unit: 'm',
          lrv: 0,
          urv: 1.2,
        },
      ],
    };
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(new Response(JSON.stringify(map), { status: 200 }))),
    );
    await act(async () => {
      render(<IoMapPrintPage plantId="p" />);
    });
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
      'Mapa de I/O · Caldeira com tubulão',
    );
    const row = screen.getByTestId('io-map-row');
    expect(row).toHaveTextContent('Input register');
    expect(row).toHaveTextContent('lê');
    expect(screen.getByText(/NAMUR NE43/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Baixar CSV' })).toHaveAttribute(
      'href',
      '/api/plants/p/io-map.csv',
    );
  });
});
