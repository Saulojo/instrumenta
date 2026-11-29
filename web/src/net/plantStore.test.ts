import { beforeEach, describe, expect, it } from 'vitest';
import { FakeSocket } from './fakeSocket';
import { isMasterConnected, PlantStore } from './plantStore';
import { modbus, plantId, state, welcome } from './testData';

function connectedStore(recentSeconds = 120) {
  const store = new PlantStore(plantId, {
    url: 'ws://teste',
    createSocket: (url) => new FakeSocket(url),
    history: { recentSeconds, coarsePeriodSeconds: 0.5 },
  });
  store.start();
  FakeSocket.last.open();
  FakeSocket.last.receive(welcome);
  return store;
}

describe('PlantStore', () => {
  beforeEach(() => FakeSocket.reset());

  it('guarda welcome, estado, Modbus e alarmes e avisa quem assina', () => {
    const store = connectedStore();
    let notified = 0;
    store.subscribe(() => notified++);

    FakeSocket.last.receive(state(1));
    FakeSocket.last.receive(modbus({ authorizedMasters: ['127.0.0.1'] }));
    FakeSocket.last.receive({
      type: 'alarms',
      active: [
        { signal: 'LSLL-101', sinceTime: 0.5, sinceUtc: '2026-11-19T12:00:00Z', priority: 2 },
      ],
    });

    const view = store.getSnapshot();
    expect(view.status).toBe('connected');
    expect(view.welcome?.plant.id).toBe(plantId);
    expect(view.state?.time).toBe(1);
    expect(view.modbus?.authorizedMasters).toEqual(['127.0.0.1']);
    expect(view.alarms.map((a) => a.signal)).toEqual(['LSLL-101']);
    expect(notified).toBe(3);
  });

  it('reduz o histórico fora da janela recente e o recomeça quando a planta é reiniciada', () => {
    const store = connectedStore(1);
    for (let i = 0; i <= 40; i++) {
      FakeSocket.last.receive(state(i * 0.05));
    }

    let history = store.getSnapshot().history;
    const old = history.filter((p) => p.time < 1).map((p) => Math.round(p.time * 100) / 100);
    expect(old).toEqual([0, 0.5]); // antes da janela de 1 s, um ponto a cada 0,5 s
    expect(history.filter((p) => p.time >= 1)).toHaveLength(21);
    expect(store.getSnapshot().historyLength).toBe(23);

    FakeSocket.last.receive(state(0.05, 1));
    history = store.getSnapshot().history;
    expect(history.map((p) => p.time)).toEqual([0.05]);
  });

  it('começa pelo histórico que o servidor manda ao conectar (D47)', () => {
    const store = connectedStore();
    FakeSocket.last.receive({
      type: 'history',
      run: 2,
      times: [0.05, 0.1],
      inputs: [
        [1, 0.8, 0.5, 0.5],
        [1, 0.8, 0.5, 0.5],
      ],
      outputs: [
        [0.6, 1e6, 2, 2, 1],
        [0.61, 1e6, 2, 2, 1],
      ],
    });
    FakeSocket.last.receive(state(0.1, 2));
    FakeSocket.last.receive(state(0.15, 2));

    const view = store.getSnapshot();
    expect(view.history.map((p) => p.time)).toEqual([0.05, 0.1, 0.15]);
    expect(view.history[1]?.outputs[0]).toBe(0.61);
  });

  it('não perde a tendência quando reconecta à mesma planta', () => {
    const store = connectedStore();
    FakeSocket.last.receive(state(1));
    FakeSocket.last.receive(state(1.05));

    FakeSocket.last.drop();
    FakeSocket.reset();
    store.stop();
    store.start();
    FakeSocket.last.open();
    FakeSocket.last.receive(welcome);
    FakeSocket.last.receive(state(2));

    expect(store.getSnapshot().history.map((p) => p.time)).toEqual([1, 1.05, 2]);
  });

  it('manda os comandos da IHM no formato do contrato', () => {
    const store = connectedStore();

    store.setDisturbance('FV-103_command', 0.9);
    store.restart();
    store.acceptPairing('a');
    store.refusePairing('b');

    expect(FakeSocket.last.sent.slice(1)).toEqual([
      { type: 'setDisturbance', input: 'FV-103_command', value: 0.9 },
      { type: 'restart' },
      { type: 'acceptPairing', requestId: 'a' },
      { type: 'refusePairing', requestId: 'b' },
    ]);
  });

  it('considera mestre conectado só com conexão autorizada', () => {
    const connection = {
      id: 1,
      address: '127.0.0.1',
      port: 50000,
      connectedUtc: '2026-11-19T12:00:00Z',
      authorized: false,
    };
    expect(isMasterConnected(null)).toBe(false);
    expect(isMasterConnected(modbus({ connections: [connection] }))).toBe(false);
    expect(isMasterConnected(modbus({ connections: [{ ...connection, authorized: true }] }))).toBe(
      true,
    );
  });
});
