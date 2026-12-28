import { useTranslation } from 'react-i18next';
import { Panel } from '../../design/components';
import {
  AlarmBand,
  toAlarmPriority,
  Trend,
  type AlarmItem,
  type TrendSeries,
} from '../../design/process';
import type {
  ActiveAlarm,
  InstrumentFaultInfo,
  WelcomeMessage,
} from '../../net/contracts.generated';
import { ModbusAreas } from '../../net/contracts.generated';
import type { PlantView, TrendPoint } from '../../net/plantStore';
import { firstIndexAtOrAfter } from '../../net/sessionHistory';
import { faultDetail, faultOf } from '../faults';
import {
  formatNumber,
  formatSignal,
  fractionOfRange,
  signalLabel,
  translateDynamic,
} from '../format';
import { CaldeiraSynoptic } from './CaldeiraSynoptic';
import { DisturbancePanel } from './DisturbancePanel';
import { ForcedPanel } from './ForcedPanel';
import { InstrumentFaceplate } from './InstrumentFaceplate';
import { NoMasterNotice } from './NoMasterNotice';
import { SignalTable } from './SignalTable';

/** Sinais da faixa de tendências, quando o cenário os tem. */
const trendSignals = ['LT-101', 'PT-101', 'FT-101', 'FT-102'];
/** Janela da faixa de tendências (a aba Gráficos mostra a sessão inteira). */
export const trendWindowSeconds = 120;

export interface ProcessTabProps {
  view: PlantView & { welcome: WelcomeMessage; state: NonNullable<PlantView['state']> };
  /** Sem mestre autorizado conectado (E01). */
  noMaster: boolean;
  canCommand: boolean;
  /** Instrumento com o detalhe aberto (T07). */
  instrument: string | null;
  onOpenInstrument: (signal: string | null) => void;
  onOpenConnection: () => void;
  onShowInMonitor: () => void;
  onShowInChart: (signal: string) => void;
  onOpenTrends: () => void;
  onDisturbance: (input: string, value: number) => void;
  onForce: (signal: string, value: number) => void;
  onRelease: (area: string, signal: string) => void;
}

/** Linhas da faixa de alarmes (E03), com a prioridade vinda do cenário (D50). */
export function alarmItems(
  t: Parameters<typeof signalLabel>[0],
  language: string,
  scenarioId: string,
  alarms: readonly ActiveAlarm[],
  faults: readonly InstrumentFaultInfo[] = [],
): AlarmItem[] {
  return alarms.map((alarm) => {
    const fault = faultOf(faults, alarm.signal);
    return {
      id: alarm.signal,
      priority: toAlarmPriority(alarm.priority),
      title: signalLabel(t, scenarioId, alarm.signal),
      detail: fault
        ? faultDetail(t, language, fault)
        : translateDynamic(t, `alarms.details.${scenarioId}.${alarm.signal}`, '') || undefined,
      since: t('alarms.since', { time: formatNumber(language, alarm.sinceTime) }),
    };
  });
}

/** Séries da tendência em % da faixa de cada instrumento (só escala do desenho, D01). */
export function trendSeries(
  welcome: WelcomeMessage,
  trend: readonly TrendPoint[],
  signals: readonly string[],
  label: (name: string) => string,
  valueText: (si: number, index: number) => string,
): (TrendSeries & { index: number })[] {
  return signals.flatMap((name) => {
    const index = welcome.outputs.findIndex((o) => o.name === name);
    const info = welcome.outputs[index];
    if (!info) return [];
    const points = trend.flatMap((p) => {
      const fraction = fractionOfRange(p.outputs[index] ?? 0, info);
      return fraction === null ? [] : [[p.time, fraction * 100] as const];
    });
    const last = trend.at(-1)?.outputs[index];
    return [
      {
        id: name,
        index,
        label: label(name),
        points,
        valueText: last === undefined ? undefined : valueText(last, index),
      },
    ];
  });
}

/**
 * IHM · Processo (T06, nível 2 da ISA-101): faixa de alarmes no topo, sinóptico, distúrbios e valores forçados
 * ao lado, tendências embaixo e o detalhe do instrumento (T07) num painel lateral.
 */
export function ProcessTab({
  view,
  noMaster,
  canCommand,
  instrument,
  onOpenInstrument,
  onOpenConnection,
  onShowInMonitor,
  onShowInChart,
  onOpenTrends,
  onDisturbance,
  onForce,
  onRelease,
}: ProcessTabProps) {
  const { t, i18n } = useTranslation();
  const { welcome, state } = view;
  const scenarioId = welcome.plant.scenarioId;
  const label = (name: string) => signalLabel(t, scenarioId, name).split(' · ')[0] ?? name;
  const series = trendSeries(
    welcome,
    // Só a janela da faixa (o histórico da sessão pode ter horas).
    view.history.slice(
      firstIndexAtOrAfter(view.history, (view.history.at(-1)?.time ?? 0) - trendWindowSeconds),
    ),
    trendSignals.filter((name) => welcome.outputs.some((o) => o.name === name)),
    label,
    (si, index) => {
      const info = welcome.outputs[index];
      return info ? formatSignal(i18n.language, si, info) : '';
    },
  );

  return (
    <div className="process">
      {noMaster && (
        <NoMasterNotice
          welcome={welcome}
          modbus={view.modbus}
          settings={view.settings}
          onOpenConnection={onOpenConnection}
        />
      )}

      <AlarmBand alarms={alarmItems(t, i18n.language, scenarioId, view.alarms, view.faults)} />

      <div className="process__main">
        <Panel
          className="process__synoptic"
          headingLevel={2}
          title={translateDynamic(
            t,
            `synoptic.${scenarioId}.title`,
            translateDynamic(t, `scenarios.names.${scenarioId}`, scenarioId),
          )}
          actions={<span className="process__hint">{t('hmi.synopticHint')}</span>}
        >
          {scenarioId === 'caldeira' ? (
            <CaldeiraSynoptic
              welcome={welcome}
              state={state}
              forced={view.forced}
              alarms={view.alarms}
              faults={view.faults}
              onOpen={(signal) => onOpenInstrument(signal)}
            />
          ) : (
            <SignalTable welcome={welcome} state={state} forced={view.forced} />
          )}
        </Panel>

        <aside className="process__side" aria-label={t('hmi.sideLabel')}>
          <DisturbancePanel
            welcome={welcome}
            state={state}
            disabled={!canCommand}
            onChange={onDisturbance}
          />
          <ForcedPanel
            welcome={welcome}
            forced={view.forced}
            disabled={!canCommand}
            onRelease={onRelease}
          />
        </aside>

        {instrument && (
          <InstrumentFaceplate
            welcome={welcome}
            state={state}
            signal={instrument}
            forced={view.forced}
            fault={faultOf(view.faults, instrument)}
            disabled={!canCommand}
            onForce={(value) => onForce(instrument, value)}
            onRelease={() => onRelease(ModbusAreas.inputRegister, instrument)}
            onShowInMonitor={onShowInMonitor}
            onShowInChart={() => onShowInChart(instrument)}
            onClose={() => onOpenInstrument(null)}
          />
        )}
      </div>

      <Panel
        className="process__trends"
        title={t('trends.heading')}
        headingLevel={2}
        actions={
          <>
            <span className="process__hint">
              {t('trends.window', { minutes: trendWindowSeconds / 60 })}
            </span>
            <button
              type="button"
              className="connection__link"
              data-testid="open-trends"
              onClick={onOpenTrends}
            >
              {t('hmi.openTrendsTab')}
            </button>
          </>
        }
      >
        <Trend
          series={series}
          windowSeconds={trendWindowSeconds}
          label={t('trends.label', {
            signals: series.map((s) => s.id).join(', '),
            minutes: trendWindowSeconds / 60,
          })}
          emptyText={t('trends.empty')}
          valueProps={(s) => {
            const value = view.history.at(-1)?.outputs[(s as (typeof series)[number]).index];
            return {
              'data-testid': `trend-value-${s.id}`,
              'data-value': value ?? '',
              'data-points': view.historyLength,
            };
          }}
        />
      </Panel>
    </div>
  );
}
