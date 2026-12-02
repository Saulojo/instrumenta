import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeSocket } from '../../net/fakeSocket';
import { SessionHistory, type TrendPoint } from '../../net/sessionHistory';
import { modbus, plantId, settings, state, welcome } from '../../net/testData';
import { chartCsv, chartPresets, chartSignals, nearest, onSegments, thin } from './charts';
import { PlantPage } from './PlantPage';

const point = (time: number, level = 0.6, pump = 1): TrendPoint => ({
  time,
  inputs: [1, 0.8, 0.5, 0.5],
  outputs: [level, 1e6, 2, 2, pump],
});

describe('histórico da sessão no navegador (D47)', () => {
  it('guarda a janela recente inteira e reduz o resto, como o servidor', () => {
    const history = new SessionHistory({ recentSeconds: 10, coarsePeriodSeconds: 1 });
    for (let i = 1; i <= 600; i++) history.add(point(i * 0.05));
    const times = history.points.map((p) => p.time);
    expect(times.filter((t) => t >= 20)).toHaveLength(201);
    expect(times.filter((t) => t < 20)).toHaveLength(20);
    expect(history.add(point(1))).toBe(false); // fora de ordem
  });

  it('respeita o limite de pontos reduzidos', () => {
    const history = new SessionHistory({
      recentSeconds: 1,
      coarsePeriodSeconds: 1,
      maxCoarsePoints: 5,
    });
    for (let i = 1; i <= 400; i++) history.add(point(i * 0.05));
    expect(history.points.filter((p) => p.time < 19)).toHaveLength(5);
  });
});

describe('gráficos (T25): funções', () => {
  const signals = chartSignals(welcome);

  it('agrupa os sinais e monta os gráficos do cenário só com os que existem', () => {
    const groups = Object.fromEntries(signals.map((s) => [s.name, s.group]));
    expect(groups['LT-101']).toBe('measurements');
    expect(groups['FV-101_command']).toBe('masterCommands');
    expect(groups['FV-103_command']).toBe('disturbances');
    expect(groups['P-101_running']).toBe('discrete');
    const [level] = chartPresets('caldeira', signals);
    expect(level?.signals).toEqual(['LT-101', 'FV-101_command', 'FT-101', 'FT-102']);
    expect(chartPresets('outro', signals)[0]?.signals).toEqual([
      'LT-101',
      'PT-101',
      'FT-101',
      'FT-102',
    ]);
  });

  it('desenha no máximo N pontos, sempre com o último', () => {
    const points = Array.from({ length: 1001 }, (_, i) => point(i));
    const drawn = thin(points, 100);
    expect(drawn.length).toBeLessThanOrEqual(102);
    expect(drawn.at(-1)?.time).toBe(1000);
  });

  it('acha o ponto mais próximo e os trechos ligados de um discreto', () => {
    const points = [
      point(0, 0.6, 0),
      point(1, 0.6, 1),
      point(2, 0.6, 1),
      point(3, 0.6, 0),
      point(4, 0.6, 1),
    ];
    expect(nearest(points, 1.4)?.time).toBe(1);
    const pump = signals.find((s) => s.name === 'P-101_running');
    if (!pump) throw new Error('sem P-101_running');
    expect(onSegments(points, pump, 5)).toEqual([
      [1, 3],
      [4, 5],
    ]);
  });

  it('exporta o trecho em CSV, em unidade de engenharia e com ponto decimal', () => {
    const chosen = signals.filter((s) => s.name === 'LT-101' || s.name === 'PT-101');
    expect(chartCsv([point(1.05)], chosen)).toBe('time_s,LT-101 (m),PT-101 (bar)\n1.050,0.6,10\n');
  });
});

describe('aba Gráficos (T25)', () => {
  beforeEach(() => {
    FakeSocket.reset();
    window.localStorage.clear();
    window.history.replaceState(null, '', `/plants/${plantId}#trends`);
  });
  afterEach(() => window.history.replaceState(null, '', '/'));

  function renderGraphs() {
    render(
      <PlantPage
        plantId={plantId}
        storeOptions={{ url: 'ws://teste', createSocket: (url) => new FakeSocket(url) }}
      />,
    );
    const socket = FakeSocket.last;
    act(() => {
      socket.open();
      socket.receive(welcome);
      socket.receive({
        type: 'history',
        run: 0,
        times: [1, 2, 3],
        inputs: [
          [1, 0.8, 0.5, 0.5],
          [1, 0.8, 0.5, 0.5],
          [1, 0.8, 0.5, 0.7],
        ],
        outputs: [
          [0.6, 1e6, 2, 2, 1],
          [0.65, 1e6, 2, 2, 1],
          [0.7, 1e6, 2, 2, 1],
        ],
      });
      socket.receive(state(3.05));
      socket.receive(modbus());
      socket.receive(settings());
    });
    return socket;
  }

  it('mostra o histórico recebido ao conectar, com os gráficos do cenário', () => {
    renderGraphs();
    expect(screen.getByTestId('graphs')).toHaveAttribute('data-points', '4');
    const level = screen.getByTestId('chart-level');
    expect(within(level).getByRole('heading', { name: 'Malha de nível' })).toBeInTheDocument();
    expect(level.querySelector('polyline[data-signal="LT-101"]')?.getAttribute('points')).toMatch(
      /,.*,.*,/,
    );
    expect(screen.getByTestId('chart-discrete')).toHaveTextContent('P-101');
  });

  it('o cursor pelas setas mostra os valores daquele instante; esconder um sinal tira a linha', () => {
    renderGraphs();
    const plot = screen.getByRole('group', { name: /Gráfico Malha de nível/ });
    fireEvent.keyDown(plot, { key: 'Home' });
    expect(screen.getByTestId('chart-cursor')).toHaveTextContent('t = 1,000 s');
    expect(screen.getByTestId('chart-value-LT-101')).toHaveTextContent('0,600 m');

    fireEvent.click(screen.getByTestId('chart-signal-LT-101'));
    expect(document.querySelector('polyline[data-signal="LT-101"]')).toBeNull();
  });

  it('congelar para a janela; exportar baixa o CSV do trecho', () => {
    const socket = renderGraphs();
    fireEvent.click(screen.getByTestId('chart-freeze'));
    expect(screen.getByTestId('chart-freeze')).toHaveAttribute('aria-pressed', 'true');
    act(() => socket.receive(state(10)));
    expect(screen.getByTestId('graphs')).toHaveAttribute('data-points', '5');
    expect(screen.getByTestId('chart-value-LT-101')).toHaveTextContent('0,600 m'); // o último até o congelamento

    const created = vi.fn(() => 'blob:x');
    vi.stubGlobal('URL', { ...URL, createObjectURL: created, revokeObjectURL: vi.fn() });
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    fireEvent.click(screen.getByTestId('chart-export'));
    expect(created).toHaveBeenCalled();
    expect(click).toHaveBeenCalled();
    vi.unstubAllGlobals();
    click.mockRestore();
  });
});
