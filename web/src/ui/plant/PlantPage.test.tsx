import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeSocket } from '../../net/fakeSocket';
import { modbus, plantId, settings, state, welcome } from '../../net/testData';
import { exceptionWindowMs } from './masterState';
import { PlantPage, reconnectNoticeDelayMs } from './PlantPage';
import { tabsStorageKey } from './tabs';

const request = {
  id: 'b3c1',
  address: '127.0.0.1',
  requestedUtc: '2026-11-19T12:00:00Z',
  expiresUtc: '2026-11-19T12:01:00Z',
  waitingConnections: 1,
};

const authorized = modbus({
  authorizedMasters: ['127.0.0.1'],
  connections: [
    {
      id: 1,
      address: '127.0.0.1',
      port: 50000,
      connectedUtc: '2026-11-19T12:00:00Z',
      authorized: true,
    },
  ],
});

function renderPlant() {
  const view = render(
    <PlantPage
      plantId={plantId}
      storeOptions={{ url: 'ws://teste', createSocket: (url) => new FakeSocket(url) }}
    />,
  );
  const socket = FakeSocket.last;
  act(() => {
    socket.open();
    socket.receive(welcome);
    socket.receive(state(12.5));
    socket.receive(modbus());
    socket.receive(settings());
    socket.receive({ type: 'forced', inputs: [] });
  });
  return { socket, ...view };
}

/** Abre uma ferramenta pelo + (T23). */
function openTool(id: string) {
  fireEvent.click(screen.getByTestId('new-tab'));
  fireEvent.click(screen.getByTestId(`launch-${id}`));
}

beforeEach(() => {
  FakeSocket.reset();
  window.localStorage.clear();
  window.history.replaceState(null, '', `/plants/${plantId}`);
});

afterEach(() => {
  vi.useRealTimers();
});

describe('planta: barra de estado (D49)', () => {
  it('mostra mestre, situação, tempo simulado e alarmes; o WebSocket só aparece com problema', () => {
    const { socket } = renderPlant();

    expect(screen.getByTestId('connection-status')).toHaveTextContent('Conectado');
    expect(screen.getByTestId('connection-status')).not.toBeVisible();
    expect(screen.getByTestId('simulated-time')).toHaveTextContent('12,50 s');
    expect(screen.getByTestId('master-status')).toHaveTextContent('Nenhum mestre conectado');
    expect(screen.getByTestId('plant-status')).toHaveTextContent('Rodando');
    expect(screen.getByTestId('alarm-count')).toHaveTextContent('Sem alarmes');

    act(() =>
      socket.receive({
        type: 'alarms',
        active: [
          { signal: 'LSLL-101', sinceTime: 3.2, sinceUtc: '2026-11-19T12:00:00Z', priority: 2 },
        ],
      }),
    );
    expect(screen.getByTestId('alarm-count')).toHaveTextContent('Alarmes ativos: 1');
    const band = screen.getByRole('region', { name: 'Alarmes' });
    expect(within(band).getByText('LSLL-101 · Nível muito baixo')).toBeInTheDocument();
    expect(within(band).getByRole('img', { name: 'Prioridade 2' })).toBeInTheDocument();
  });

  it('as exportações ficam no menu Exportar', () => {
    renderPlant();
    fireEvent.click(screen.getByTestId('export-menu'));
    expect(screen.getByTestId('download-csv')).toHaveAttribute(
      'href',
      `/api/plants/${plantId}/recording`,
    );
    expect(screen.getByTestId('io-map-csv')).toHaveAttribute(
      'href',
      `/api/plants/${plantId}/io-map.csv`,
    );
    expect(screen.getByTestId('io-map-pdf')).toHaveAttribute('href', `/plants/${plantId}/io-map`);
    expect(screen.getByTestId('io-map-pdf')).toHaveAttribute('target', '_blank');
  });

  it('reiniciar pede confirmação num diálogo; cancelar não manda nada', () => {
    const { socket } = renderPlant();
    const sent = socket.sent.length;

    fireEvent.click(screen.getByTestId('restart'));
    const dialog = screen.getByRole('dialog', { name: 'Reiniciar a planta?' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancelar' }));
    expect(socket.sent).toHaveLength(sent);

    fireEvent.click(screen.getByTestId('restart'));
    fireEvent.click(
      within(screen.getByRole('dialog', { name: 'Reiniciar a planta?' })).getByRole('button', {
        name: 'Reiniciar',
      }),
    );
    expect(socket.sent.at(-1)).toEqual({ type: 'restart' });
  });

  it('o mestre aparece com erro quando o servidor responde com exceção Modbus, e volta depois', () => {
    vi.useFakeTimers();
    const { socket } = renderPlant();
    act(() => socket.receive(authorized));
    expect(screen.getByTestId('master-status')).toHaveTextContent('Mestre conectado');
    expect(screen.getByText('· 127.0.0.1')).toBeInTheDocument();

    act(() => socket.receive({ ...authorized, exceptionResponses: 3 }));
    expect(screen.getByTestId('master-status')).toHaveTextContent('Mestre com exceções Modbus');

    act(() => vi.advanceTimersByTime(exceptionWindowMs + 100));
    expect(screen.getByTestId('master-status')).toHaveTextContent('Mestre conectado');
  });
});

describe('planta: abas (D49) e menu de nova aba (T23)', () => {
  it('Processo é fixa; o + abre a ferramenta numa aba, que fica na URL e lembrada no navegador', () => {
    const { unmount } = renderPlant();
    expect(screen.getByTestId('tab-process')).toHaveAttribute('aria-current', 'page');
    expect(screen.queryByTestId('close-tab-process')).not.toBeInTheDocument();

    openTool('settings');
    expect(screen.getByTestId('tab-settings')).toHaveAttribute('aria-current', 'page');
    expect(window.location.hash).toBe('#settings');
    expect(screen.getByTestId('settings-format-float32')).toBeInTheDocument();
    expect(JSON.parse(window.localStorage.getItem(tabsStorageKey(plantId)) ?? '')).toEqual([
      'settings',
    ]);

    // Já aberta: o + vai para ela, sem outra aba.
    fireEvent.click(screen.getByTestId('tab-process'));
    fireEvent.click(screen.getByTestId('new-tab'));
    expect(within(screen.getByTestId('launch-settings')).getByText('aberta')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('launch-settings'));
    expect(screen.getAllByTestId(/^tab-/)).toHaveLength(2);

    // Reabrir a planta: a aba continua lá.
    unmount();
    window.history.replaceState(null, '', `/plants/${plantId}`);
    renderPlant();
    expect(screen.getByTestId('tab-settings')).toBeInTheDocument();
    expect(screen.getByTestId('tab-process')).toHaveAttribute('aria-current', 'page');
  });

  it('fechar a aba ativa vai para a vizinha; o fragmento antigo #communication abre Configurações', () => {
    window.history.replaceState(null, '', `/plants/${plantId}#communication`);
    render(
      <PlantPage
        plantId={plantId}
        storeOptions={{ url: 'ws://teste', createSocket: (url) => new FakeSocket(url) }}
      />,
    );
    act(() => {
      FakeSocket.last.open();
      FakeSocket.last.receive(welcome);
      FakeSocket.last.receive(state(1));
      FakeSocket.last.receive(settings());
    });
    expect(window.location.hash).toBe('#settings');
    expect(screen.getByTestId('tab-settings')).toHaveAttribute('aria-current', 'page');

    openTool('log');
    fireEvent.click(screen.getByTestId('close-tab-log'));
    expect(screen.queryByTestId('tab-log')).not.toBeInTheDocument();
    expect(screen.getByTestId('tab-settings')).toHaveAttribute('aria-current', 'page');
    expect(window.location.hash).toBe('#settings');
  });

  it('a busca acha a ferramenta pela descrição, sem acento, e os instrumentos pela tag', () => {
    renderPlant();
    fireEvent.click(screen.getByTestId('new-tab'));
    const launcher = screen.getByRole('dialog', { name: 'Abrir em nova aba' });
    expect(screen.getByTestId('launcher-search')).toHaveFocus();

    fireEvent.change(screen.getByTestId('launcher-search'), { target: { value: 'analogico' } });
    expect(within(launcher).getByTestId('launch-settings')).toBeInTheDocument();
    expect(within(launcher).queryByTestId('launch-monitor')).not.toBeInTheDocument();
    expect(within(launcher).queryByTestId('launch-instrument-LT-101')).not.toBeInTheDocument();

    fireEvent.change(screen.getByTestId('launcher-search'), { target: { value: 'lt-1' } });
    expect(within(launcher).getByTestId('launch-instrument-LT-101')).toBeInTheDocument();
    expect(within(launcher).queryByTestId('launch-settings')).not.toBeInTheDocument();

    fireEvent.keyDown(launcher, { key: 'Escape' });
    expect(screen.queryByRole('dialog', { name: 'Abrir em nova aba' })).not.toBeInTheDocument();
    expect(screen.getByTestId('new-tab')).toHaveFocus();
  });

  it('o menu da planta avisa que sair não a desliga e troca o tema', () => {
    renderPlant();
    fireEvent.click(screen.getByTestId('plant-menu'));
    expect(
      screen.getByText(/Planta temporária: sem ninguém nem mestre conectado/),
    ).toBeInTheDocument();
    expect(screen.getByText('Caldeira com tubulão · porta Modbus 15003')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('menuitemradio', { name: 'Tema: escuro' }));
    expect(document.documentElement).toHaveAttribute('data-theme', 'dark');
    document.documentElement.removeAttribute('data-theme');
  });
});

describe('planta: Processo (T06) e detalhe do instrumento (T07)', () => {
  it('sem mestre (E01), mostra servidor, porta, Unit ID e formato, e leva à aba Conexão', () => {
    const { socket } = renderPlant();
    const notice = screen.getByTestId('no-master');
    expect(within(notice).getByTestId('modbus-port')).toHaveTextContent('15003');
    expect(within(notice).getByTestId('modbus-unit-id')).toHaveTextContent('1');
    expect(notice).toHaveTextContent('0–27648 (Siemens)');

    fireEvent.click(within(notice).getByRole('button', { name: 'Abrir a aba Conexão' }));
    expect(screen.getByTestId('tab-connection')).toHaveAttribute('aria-current', 'page');

    fireEvent.click(screen.getByTestId('tab-process'));
    act(() => socket.receive(authorized));
    expect(screen.queryByTestId('no-master')).not.toBeInTheDocument();
  });

  it('valores no sinóptico e na tendência; o distúrbio vai em SI', () => {
    const { socket } = renderPlant();
    expect(screen.getByTestId('tag-LT-101')).toHaveTextContent('LT-101 · nível0,600 m');
    expect(screen.getByTestId('trend-value-PT-101')).toHaveTextContent('10,00 bar');
    expect(screen.getByTestId('trend-value-FT-102')).toHaveAttribute('data-value', '2');

    fireEvent.change(screen.getByTestId('disturbance-FV-103_command'), { target: { value: '90' } });
    expect(socket.sent.at(-1)).toEqual({
      type: 'setDisturbance',
      input: 'FV-103_command',
      value: 0.9,
    });
  });

  it('a medição abre o detalhe; forçar manda o valor digitado e avisa; Esc fecha', () => {
    const { socket } = renderPlant();
    fireEvent.click(screen.getByTestId('tag-LT-101'));
    const faceplate = screen.getByTestId('faceplate');
    expect(
      within(faceplate).getByRole('heading', { name: 'LT-101 · Nível do tubulão' }),
    ).toHaveFocus();
    expect(faceplate).toHaveTextContent('Transmissor de nível · HART');
    expect(faceplate).toHaveTextContent('50,0 %');
    expect(faceplate).toHaveTextContent('Input register 0 (30001)');
    // Revisão de 21/12/2026: forçar muda só a leitura do mestre, não o processo (D30).
    expect(faceplate).toHaveTextContent('Só a leitura muda: o processo continua igual.');

    fireEvent.change(within(faceplate).getByTestId('faceplate-force-value'), {
      target: { value: '0,3' },
    });
    fireEvent.click(within(faceplate).getByTestId('faceplate-force'));
    expect(socket.sent.at(-1)).toEqual({
      type: 'forceInput',
      area: 'input-register',
      signal: 'LT-101',
      value: 0.3,
    });
    expect(screen.getByText('LT-101 forçado em 0,300 m')).toBeInTheDocument();

    act(() =>
      socket.receive({
        type: 'forced',
        inputs: [{ area: 'input-register', signal: 'LT-101', value: 0.3 }],
      }),
    );
    expect(screen.getByTestId('forced-panel')).toHaveTextContent(
      'Só a leitura muda: o processo continua igual.',
    );
    fireEvent.click(within(faceplate).getByTestId('faceplate-release'));
    expect(socket.sent.at(-1)).toEqual({
      type: 'releaseInput',
      area: 'input-register',
      signal: 'LT-101',
    });

    fireEvent.keyDown(faceplate, { key: 'Escape' });
    expect(screen.queryByTestId('faceplate')).not.toBeInTheDocument();
  });

  it('o instrumento do menu de nova aba abre o detalhe na aba Processo', () => {
    renderPlant();
    openTool('log');
    fireEvent.click(screen.getByTestId('new-tab'));
    fireEvent.click(screen.getByTestId('launch-instrument-PT-101'));
    expect(screen.getByTestId('tab-process')).toHaveAttribute('aria-current', 'page');
    expect(screen.getByTestId('faceplate')).toHaveTextContent('PT-101 · Pressão do vapor');
  });
});

describe('planta: pareamento (T05b, E02)', () => {
  it('pergunta pelo pareamento e mostra "Mestre conectado" depois do aceite', () => {
    const { socket } = renderPlant();
    act(() => socket.receive(modbus({ pendingRequests: [request] })));
    const dialog = screen.getByTestId('pairing-dialog');
    expect(dialog).toHaveTextContent('Aceitar conexão de 127.0.0.1?');
    expect(dialog).toHaveTextContent('Porta da planta15003');
    expect(screen.getByTestId('master-status')).toHaveTextContent('Pedido de conexão de 127.0.0.1');

    fireEvent.click(within(dialog).getByRole('button', { name: 'Aceitar' }));
    expect(socket.sent.at(-1)).toEqual({ type: 'acceptPairing', requestId: 'b3c1' });

    act(() => socket.receive(authorized));
    expect(screen.queryByTestId('pairing-dialog')).not.toBeInTheDocument();
    expect(screen.getByTestId('master-status')).toHaveTextContent('Mestre conectado');
  });

  it('recusa pelo botão Recusar', () => {
    const { socket } = renderPlant();
    act(() => socket.receive(modbus({ pendingRequests: [{ ...request, id: 'c4d2' }] })));
    fireEvent.click(screen.getByRole('button', { name: 'Recusar' }));
    expect(socket.sent.at(-1)).toEqual({ type: 'refusePairing', requestId: 'c4d2' });
  });

  it('fechado sem resposta, o pedido fica na barra de estado com Responder, que reabre o diálogo', () => {
    const { socket } = renderPlant();
    act(() => socket.receive(modbus({ pendingRequests: [request] })));
    fireEvent(screen.getByTestId('pairing-dialog'), new Event('cancel'));
    expect(screen.queryByTestId('pairing-dialog')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Responder' }));
    expect(screen.getByTestId('pairing-dialog')).toBeInTheDocument();
  });
});

describe('planta: avisos (E05, E06)', () => {
  it('reconectando: o aviso só aparece depois de 1 s, com a hora em que os valores pararam', () => {
    vi.useFakeTimers();
    const { socket } = renderPlant();
    act(() => socket.drop());
    expect(screen.getByTestId('connection-status')).toHaveTextContent(
      'Conexão perdida; reconectando…',
    );
    expect(screen.queryByText(/Os valores na tela estão parados desde/)).not.toBeInTheDocument();

    act(() => vi.advanceTimersByTime(reconnectNoticeDelayMs + 50));
    expect(screen.getByText(/Os valores na tela estão parados desde/)).toBeInTheDocument();
    expect(screen.getByTestId('connection-status')).toBeVisible();
  });

  it('versão incompatível: diz as duas versões e oferece recarregar', () => {
    render(
      <PlantPage
        plantId={plantId}
        storeOptions={{
          url: 'ws://teste',
          createSocket: (url) => new FakeSocket(url),
          protocolVersion: 2,
        }}
      />,
    );
    act(() => {
      FakeSocket.last.open();
      FakeSocket.last.receive({
        type: 'incompatible',
        serverProtocolVersion: 1,
        clientProtocolVersion: 2,
      });
    });

    expect(screen.getByTestId('connection-status')).toHaveTextContent('Versão incompatível');
    expect(screen.getByRole('heading', { name: 'O site foi atualizado' })).toBeInTheDocument();
    expect(screen.getByTestId('incompatible')).toHaveTextContent(
      'Esta página usa a versão 2 do protocolo, mas o servidor usa a versão 1.',
    );
    expect(screen.getByRole('button', { name: 'Recarregar a página' })).toBeInTheDocument();
  });

  it('planta que não existe mais: leva a abrir outra planta', () => {
    render(
      <PlantPage
        plantId={plantId}
        storeOptions={{ url: 'ws://teste', createSocket: (url) => new FakeSocket(url) }}
      />,
    );
    act(() => {
      FakeSocket.last.open();
      FakeSocket.last.receive({ type: 'error', code: 'plant-not-found', fatal: true });
    });
    expect(
      screen.getByRole('heading', { name: 'Esta planta não existe mais' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Abrir outra planta' })).toHaveAttribute(
      'href',
      '/scenarios',
    );
  });

  it('erro não fatal aparece como aviso e se fecha', () => {
    const { socket } = renderPlant();
    act(() => socket.receive({ type: 'error', code: 'plant-not-running', fatal: false }));
    expect(screen.getByTestId('socket-error')).toHaveTextContent('A planta não está rodando');
    fireEvent.click(screen.getByRole('button', { name: 'Fechar aviso' }));
    expect(screen.queryByTestId('socket-error')).not.toBeInTheDocument();
  });
});

describe('planta de uma atividade (Etapa 12)', () => {
  const activityPlant = {
    ...welcome.plant,
    name: 'Malha de nível',
    saved: true,
    mine: false,
    activity: {
      classId: 'c-1',
      className: 'Turma A',
      activityId: 'a-1',
      group: 'Equipe 03',
      trialsLocked: true,
    },
  };
  const fault = {
    signal: 'LT-101',
    fault: 'openSensor',
    announced: true,
    sinceUtc: '2026-12-28T12:00:00Z',
    author: 'Rita',
  };

  it('o professor que observa vê a falha escondida e não comanda nada (D91)', () => {
    const { socket } = renderPlant();
    act(() => {
      socket.receive({ ...welcome, observer: true, plant: activityPlant });
      socket.receive({ type: 'faults', faults: [{ ...fault, announced: false }] });
      socket.receive(modbus({ pendingRequests: [request] }));
    });
    expect(screen.getByTestId('observer-notice')).toHaveTextContent('LT-101 (sensor aberto)');
    expect(screen.queryByTestId('pairing-dialog')).toBeNull();
    for (const id of ['pause', 'restart', 'disturbance-FV-103_command']) {
      expect(screen.getByTestId(id)).toBeDisabled();
    }
    fireEvent.click(screen.getByTestId('export-menu'));
    expect(screen.getByTestId('download-csv')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Voltar ao painel da turma' })).toHaveAttribute(
      'href',
      '/classes/c-1/activities/a-1/live',
    );
    openTool('settings');
    expect(screen.getByTestId('settings-unit-id')).toBeDisabled();
  });

  it('o aluno avisado vê o alarme com a falha e quem a injetou; o diagnóstico fica travado (D90)', () => {
    const { socket } = renderPlant();
    act(() => {
      socket.receive({ ...welcome, plant: activityPlant });
      socket.receive({ ...settings({ diagnosticsEnabled: false }), diagnosticsLocked: true });
      socket.receive({ type: 'faults', faults: [fault] });
      socket.receive({
        type: 'alarms',
        active: [{ signal: 'fault:LT-101', sinceTime: 10, sinceUtc: fault.sinceUtc, priority: 2 }],
      });
    });
    const alarm = document.querySelector('[data-alarm="fault:LT-101"]');
    expect(alarm).toHaveTextContent('Falha de instrumento · LT-101');
    expect(alarm).toHaveTextContent('sensor aberto, injetada por Rita');
    expect(screen.getByTestId('tag-LT-101')).toHaveAttribute('data-state', 'fault');
    expect(screen.queryByTestId('share')).toBeNull();
    expect(screen.getByTestId('plant-menu')).toHaveTextContent('Malha de nível · Equipe 03');
    fireEvent.click(screen.getByTestId('export-menu'));
    expect(screen.queryByTestId('download-csv')).toBeNull();
    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' });
    openTool('settings');
    expect(screen.getByTestId('settings-diagnostics')).toBeDisabled();
    expect(screen.getByTestId('settings-unit-id')).toBeEnabled();
  });
});
