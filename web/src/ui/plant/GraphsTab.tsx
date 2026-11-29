import { Download, Pause, Play } from 'lucide-react';
import { useState, type KeyboardEvent, type PointerEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, Checkbox, Panel, SectionLabel, SegmentedControl } from '../../design/components';
import type { WelcomeMessage } from '../../net/contracts.generated';
import type { TrendPoint } from '../../net/sessionHistory';
import { formatNumber, formatSignal, signalLabel } from '../format';
import {
  chartCsv,
  chartGroups,
  chartPresets,
  chartSignals,
  nearest,
  onSegments,
  polyline,
  thin,
  valueAt,
  visibleSlice,
  type ChartSignal,
} from './charts';

/** Janelas de tempo, em segundos; `session` mostra a sessão inteira (D47). */
const windows = ['120', '600', '1800', 'session'] as const;
type WindowId = (typeof windows)[number];

/** Pontos desenhados por linha, no máximo (o histórico pode ter horas). */
const maxDrawnPoints = 800;
const plotWidth = 1000;
const plotHeight = 220;

export interface GraphsTabProps {
  welcome: WelcomeMessage;
  history: readonly TrendPoint[];
  /** Muda a cada ponto novo (o vetor do histórico cresce no lugar). */
  historyLength: number;
  /** Sinais mostrados (a escolha fica na planta, para o monitor e o detalhe poderem mandar um sinal para cá). */
  selected: ReadonlySet<string>;
  onToggle: (signal: string) => void;
}

/**
 * Gráficos (T25): tendências grandes da sessão inteira (D47), com janela de tempo, congelar, cursor (mouse ou
 * setas) que mostra os valores de todos os sinais no mesmo instante, escolha de sinais e exportação do trecho
 * em CSV. Linhas em % da faixa, diferentes pela cor e pelo traço (ISA-101 I4).
 */
export function GraphsTab({ welcome, history, historyLength, selected, onToggle }: GraphsTabProps) {
  const { t, i18n } = useTranslation();
  const scenarioId = welcome.plant.scenarioId;
  const [windowId, setWindowId] = useState<WindowId>('120');
  const [frozenEnd, setFrozenEnd] = useState<number | null>(null);
  const [cursor, setCursor] = useState<number | null>(null);

  const signals = chartSignals(welcome);
  const presets = chartPresets(scenarioId, signals);
  const byName = new Map(signals.map((s) => [s.name, s]));
  const latest = history.at(-1)?.time ?? 0;
  const end = frozenEnd ?? latest;
  const start = windowId === 'session' ? (history[0]?.time ?? 0) : end - Number(windowId);
  const visible = visibleSlice(history, start, end);
  const drawn = thin(visible, maxDrawnPoints);
  const cursorPoint = cursor === null ? undefined : nearest(visible, cursor);
  const shownSignals = signals.filter((s) => selected.has(s.name));
  const digital = shownSignals.filter((s) => s.group === 'discrete');

  const label = (s: ChartSignal) => {
    const tag = s.name.replace(/_.*$/, '');
    if (s.name.endsWith('_command')) return `${tag} ${t('charts.command')}`;
    if (s.name.endsWith('_position')) return `${tag} ${t('charts.position')}`;
    return tag;
  };
  const valueText = (s: ChartSignal, point: TrendPoint | undefined) => {
    const value = point ? valueAt(point, s) : undefined;
    if (value === undefined) return '';
    return s.info.kind === 'digital'
      ? value >= 0.5
        ? t('values.on')
        : t('values.off')
      : formatSignal(i18n.language, value, s.info);
  };
  const timeText = (time: number) =>
    t('charts.cursorTime', { time: formatNumber(i18n.language, time) });

  const axis =
    windowId === 'session'
      ? [timeText(start), frozenEnd === null ? t('charts.axisNow') : timeText(end)]
      : [
          t('charts.axisMinutesAgo', { count: Number(windowId) / 60 }),
          t('charts.axisMinutesAgo', { count: Number(windowId) / 120 }),
          frozenEnd === null ? t('charts.axisNow') : timeText(end),
        ];

  function exportCsv() {
    const csv = chartCsv(visible, shownSignals);
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `${scenarioId}-graficos-${Math.round(start)}-${Math.round(end)}s.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }

  /** Cursor pelo mouse (posição no gráfico) e pelas setas (1/50 da janela por toque). */
  const cursorHandlers = {
    onPointerMove: (event: PointerEvent<HTMLDivElement>) => {
      const box = event.currentTarget.getBoundingClientRect();
      const fraction = (event.clientX - box.left) / (box.width || 1);
      setCursor(start + Math.min(1, Math.max(0, fraction)) * (end - start));
    },
    onPointerLeave: () => setCursor(null),
    onKeyDown: (event: KeyboardEvent<HTMLDivElement>) => {
      const step = (end - start) / 50;
      const from = cursor ?? end;
      const moves: Record<string, number> = {
        ArrowLeft: Math.max(start, from - step),
        ArrowRight: Math.min(end, from + step),
        Home: start,
        End: end,
      };
      if (event.key in moves) {
        event.preventDefault();
        setCursor(moves[event.key] ?? null);
      } else if (event.key === 'Escape') {
        setCursor(null);
      }
    },
  };
  const cursorX = cursorPoint
    ? ((cursorPoint.time - start) / (end - start || 1)) * plotWidth
    : null;

  return (
    <div className="graphs" data-testid="graphs" data-points={historyLength}>
      <div className="graphs__toolbar" role="toolbar" aria-label={t('charts.controls')}>
        <span className="graphs__label">{t('charts.window')}</span>
        <SegmentedControl
          label={t('charts.windowLabel')}
          value={windowId}
          options={windows.map((w) => ({
            value: w,
            label:
              w === 'session'
                ? t('charts.windows.session')
                : t('charts.windows.minutes', { count: Number(w) / 60 }),
            testId: `chart-window-${w}`,
          }))}
          onChange={setWindowId}
        />
        <Button
          size="sm"
          icon={frozenEnd === null ? Pause : Play}
          aria-pressed={frozenEnd !== null}
          data-testid="chart-freeze"
          onClick={() => setFrozenEnd(frozenEnd === null ? latest : null)}
        >
          {t('charts.freeze')}
        </Button>
        <span className="graphs__cursor" aria-live="polite" data-testid="chart-cursor">
          {cursorPoint ? timeText(cursorPoint.time) : ''}
        </span>
        <Button
          size="sm"
          icon={Download}
          className="graphs__export"
          disabled={visible.length === 0 || shownSignals.length === 0}
          data-testid="chart-export"
          onClick={exportCsv}
        >
          {t('charts.exportRange')}
        </Button>
      </div>

      <div className="graphs__body">
        <aside className="graphs__signals" aria-label={t('charts.signals')}>
          {chartGroups.map((group) => {
            const items = signals.filter((s) => s.group === group);
            if (items.length === 0) return null;
            return (
              <div key={group} className="graphs__group">
                <SectionLabel>{t(`charts.groups.${group}`)}</SectionLabel>
                {items.map((s) => (
                  <Checkbox
                    key={s.name}
                    label={signalLabel(t, scenarioId, s.name)}
                    checked={selected.has(s.name)}
                    data-testid={`chart-signal-${s.name}`}
                    onChange={() => onToggle(s.name)}
                  />
                ))}
              </div>
            );
          })}
          <p className="ui-field__hint">{t('charts.legendHint')}</p>
        </aside>

        <div className="graphs__charts">
          {presets.map((preset) => {
            const series = preset.signals
              .map((name, position) => ({ signal: byName.get(name), style: position + 1 }))
              .filter(
                (s): s is { signal: ChartSignal; style: number } =>
                  s.signal !== undefined && selected.has(s.signal.name),
              );
            const title = t(`charts.presets.${preset.id as 'level'}.title`);
            return (
              <Panel
                key={preset.id}
                title={title}
                headingLevel={2}
                actions={
                  <span className="process__hint">
                    {series.map((s) => label(s.signal)).join(' · ')}
                  </span>
                }
                data-testid={`chart-${preset.id}`}
              >
                <div
                  className="graphs__plot"
                  role="group"
                  tabIndex={0}
                  aria-label={t('charts.plotLabel', { name: title })}
                  {...cursorHandlers}
                >
                  <svg
                    className="ui-trend__plot"
                    width="100%"
                    height={plotHeight}
                    viewBox={`0 0 ${plotWidth} ${plotHeight}`}
                    preserveAspectRatio="none"
                    aria-hidden="true"
                  >
                    {[0.25, 0.5, 0.75].map((f) => (
                      <path
                        key={f}
                        className="ui-trend__grid"
                        d={`M0 ${plotHeight * f} H${plotWidth}`}
                      />
                    ))}
                    {series.map(({ signal, style }) => (
                      <polyline
                        key={signal.name}
                        className={`ui-trend__line ui-trend__line--${style}`}
                        data-signal={signal.name}
                        points={polyline(drawn, signal, start, end, plotWidth, plotHeight)}
                      />
                    ))}
                    {cursorX !== null && (
                      <path className="graphs__cursor-line" d={`M${cursorX} 0 V${plotHeight}`} />
                    )}
                  </svg>
                </div>
                <div className="graphs__axis" aria-hidden="true">
                  {axis.map((text, i) => (
                    <span key={i}>{text}</span>
                  ))}
                </div>
                {series.length === 0 ? (
                  <p className="graphs__empty">{t('charts.empty')}</p>
                ) : (
                  <ul className="ui-trend__legend">
                    {series.map(({ signal, style }) => (
                      <li key={signal.name} className="ui-trend__legend-item">
                        <svg className="ui-trend__swatch" width="24" height="6" aria-hidden="true">
                          <path
                            className={`ui-trend__line ui-trend__line--${style}`}
                            d="M0 3 H24"
                          />
                        </svg>
                        <span>{label(signal)}</span>
                        <span className="ui-value" data-testid={`chart-value-${signal.name}`}>
                          {valueText(signal, cursorPoint ?? visible.at(-1))}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </Panel>
            );
          })}

          {digital.length > 0 && (
            <Panel
              title={t('charts.presets.discrete.title')}
              headingLevel={2}
              data-testid="chart-discrete"
            >
              <ul className="graphs__discrete">
                {digital.map((s) => (
                  <li key={s.name} className="graphs__discrete-row">
                    <span className="graphs__discrete-label">{label(s)}</span>
                    <svg
                      className="graphs__discrete-bar"
                      viewBox={`0 0 ${plotWidth} 16`}
                      preserveAspectRatio="none"
                      aria-hidden="true"
                    >
                      {onSegments(visible, s, end).map(([from, to]) => (
                        <rect
                          key={from}
                          className="graphs__discrete-on"
                          x={((from - start) / (end - start || 1)) * plotWidth}
                          width={Math.max(1, ((to - from) / (end - start || 1)) * plotWidth)}
                          y={0}
                          height={16}
                        />
                      ))}
                    </svg>
                    <span className="ui-value graphs__discrete-value">
                      {valueText(s, cursorPoint ?? visible.at(-1))}
                    </span>
                  </li>
                ))}
              </ul>
            </Panel>
          )}
        </div>
      </div>
    </div>
  );
}
