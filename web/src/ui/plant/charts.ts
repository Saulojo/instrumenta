import type { SignalInfo, WelcomeMessage } from '../../net/contracts.generated';
import type { TrendPoint } from '../../net/sessionHistory';
import { firstIndexAtOrAfter } from '../../net/sessionHistory';
import { fractionOfRange } from '../format';

/** Um sinal que pode ir para um gráfico: entrada ou saída da planta, pela posição no `welcome`. */
export interface ChartSignal {
  name: string;
  source: 'inputs' | 'outputs';
  index: number;
  info: SignalInfo;
  group: ChartGroup;
}

/** Grupos da lista de sinais (T25). */
export const chartGroups = [
  'measurements',
  'valvePositions',
  'masterCommands',
  'disturbances',
  'discrete',
] as const;
export type ChartGroup = (typeof chartGroups)[number];

/** Todos os sinais da planta que cabem num gráfico, com o grupo de cada um. */
export function chartSignals(welcome: WelcomeMessage): ChartSignal[] {
  const disturbances = new Set(welcome.disturbances.map((d) => d.input));
  const group = (info: SignalInfo, source: 'inputs' | 'outputs'): ChartGroup => {
    if (info.kind === 'digital') return 'discrete';
    if (source === 'inputs') return disturbances.has(info.name) ? 'disturbances' : 'masterCommands';
    return info.name.endsWith('_position') ? 'valvePositions' : 'measurements';
  };
  return [
    ...welcome.outputs.map((info, index) => ({
      name: info.name,
      source: 'outputs' as const,
      index,
      info,
    })),
    ...welcome.inputs.map((info, index) => ({
      name: info.name,
      source: 'inputs' as const,
      index,
      info,
    })),
  ]
    .filter((s) => s.info.kind === 'digital' || (s.info.lrv !== null && s.info.urv !== null))
    .map((s) => ({ ...s, group: group(s.info, s.source) }));
}

/** Um gráfico: título (chave em `charts.presets`) e sinais, até 5 linhas (estilos trend-1 a trend-5). */
export interface ChartPreset {
  id: string;
  signals: readonly string[];
}

/** Gráficos de cada cenário; os outros cenários ganham um gráfico das medições. */
const scenarioPresets: Record<string, readonly ChartPreset[]> = {
  caldeira: [
    { id: 'level', signals: ['LT-101', 'FV-101_command', 'FV-101_position', 'FT-101', 'FT-102'] },
    {
      id: 'pressure',
      signals: ['PT-101', 'FV-102_command', 'FV-102_position', 'FV-103_command', 'FV-103_position'],
    },
  ],
};

export function chartPresets(scenarioId: string, signals: readonly ChartSignal[]): ChartPreset[] {
  const known = new Set(signals.map((s) => s.name));
  const presets = scenarioPresets[scenarioId] ?? [
    {
      id: 'measurements',
      signals: signals
        .filter((s) => s.group === 'measurements')
        .map((s) => s.name)
        .slice(0, 5),
    },
  ];
  return presets.map((p) => ({ ...p, signals: p.signals.filter((name) => known.has(name)) }));
}

/** Valor de um sinal num ponto, em SI. */
export function valueAt(point: TrendPoint, signal: ChartSignal): number | undefined {
  return point[signal.source][signal.index];
}

/** Pontos de `points` dentro de [start, end]. */
export function visibleSlice(
  points: readonly TrendPoint[],
  start: number,
  end: number,
): readonly TrendPoint[] {
  return points.slice(firstIndexAtOrAfter(points, start), firstIndexAtOrAfter(points, end + 1e-9));
}

/**
 * No máximo `max` pontos para desenhar, um a cada tantos (o último sempre entra). Os valores continuam os que o
 * servidor mandou; só se desenha menos.
 */
export function thin(points: readonly TrendPoint[], max: number): readonly TrendPoint[] {
  if (points.length <= max) return points;
  const stride = Math.ceil(points.length / max);
  const result: TrendPoint[] = [];
  for (let i = 0; i < points.length; i += stride) {
    const point = points[i];
    if (point) result.push(point);
  }
  const last = points.at(-1);
  if (last && result.at(-1) !== last) result.push(last);
  return result;
}

/** Linha de um sinal em % da faixa, em coordenadas do gráfico (0 a `width`, 100 % no topo). */
export function polyline(
  points: readonly TrendPoint[],
  signal: ChartSignal,
  start: number,
  end: number,
  width: number,
  height: number,
): string {
  const span = end - start || 1;
  return points
    .flatMap((p) => {
      const value = valueAt(p, signal);
      const fraction = value === undefined ? null : fractionOfRange(value, signal.info);
      if (fraction === null) return [];
      const x = ((p.time - start) / span) * width;
      const y = height - Math.min(1.05, Math.max(-0.05, fraction)) * height;
      return [`${x.toFixed(1)},${y.toFixed(1)}`];
    })
    .join(' ');
}

/** Trechos em que um sinal digital está ligado, como [início, fim] em tempo simulado. */
export function onSegments(
  points: readonly TrendPoint[],
  signal: ChartSignal,
  end: number,
): [number, number][] {
  const segments: [number, number][] = [];
  let from: number | null = null;
  for (const p of points) {
    const on = (valueAt(p, signal) ?? 0) >= 0.5;
    if (on && from === null) from = p.time;
    if (!on && from !== null) {
      segments.push([from, p.time]);
      from = null;
    }
  }
  if (from !== null) segments.push([from, end]);
  return segments;
}

/** Ponto mais próximo de `time`. */
export function nearest(points: readonly TrendPoint[], time: number): TrendPoint | undefined {
  const index = firstIndexAtOrAfter(points, time);
  const after = points[index];
  const before = points[index - 1];
  if (!before) return after;
  if (!after) return before;
  return time - before.time <= after.time - time ? before : after;
}

/**
 * CSV do trecho mostrado: tempo simulado e os sinais escolhidos em unidade de engenharia (D29), separados por
 * vírgula e com ponto decimal, para planilhas e scripts.
 */
export function chartCsv(points: readonly TrendPoint[], signals: readonly ChartSignal[]): string {
  const header = [
    'time_s',
    ...signals.map((s) => (s.info.unit ? `${s.name} (${s.info.unit})` : s.name)),
  ];
  const rows = points.map((p) =>
    [
      p.time.toFixed(3),
      ...signals.map((s) => {
        const value = valueAt(p, s);
        return value === undefined
          ? ''
          : String(Number((value * s.info.unitFactor).toPrecision(7)));
      }),
    ].join(','),
  );
  return [header.join(','), ...rows].join('\n') + '\n';
}
