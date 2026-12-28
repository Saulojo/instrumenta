import type { CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ControlValveSymbol,
  DrumSymbol,
  PumpSymbol,
  TagValue,
  toAlarmPriority,
  type AlarmPriority,
  type ValueState,
} from '../../design/process';
import {
  ModbusAreas,
  type ActiveAlarm,
  type ForcedInputInfo,
  type InstrumentFaultInfo,
  type StateMessage,
  type WelcomeMessage,
} from '../../net/contracts.generated';
import { faultOf } from '../faults';
import { formatNumber, fractionOfRange, translateDynamic } from '../format';
import { readSignal } from './signals';

/** Tamanho do desenho, em unidades do SVG; as etiquetas ficam por cima, na mesma escala. */
const stageWidth = 780;
const stageHeight = 400;

/**
 * Medições: onde fica a etiqueta (canto superior esquerdo) e se abre o detalhe do instrumento (T07).
 * As etiquetas têm fundo opaco e crescem quando forçadas (marca FORÇADO): nenhuma pode cobrir um símbolo,
 * um texto ou outra etiqueta (`ui-tests/synoptic.spec.ts`).
 */
const MEASUREMENTS: readonly { signal: string; x: number; y: number; bar?: boolean }[] = [
  { signal: 'FT-102', x: 668, y: 0 },
  { signal: 'PT-101', x: 384, y: 52, bar: true },
  { signal: 'LT-101', x: 640, y: 150, bar: true },
  { signal: 'FT-101', x: 40, y: 232 },
];

/** Posições das válvulas (o comando do mestre aparece no detalhe, no monitor e nos gráficos). */
const POSITIONS: readonly { signal: string; x: number; y: number }[] = [
  { signal: 'FV-103_position', x: 584, y: 88 },
  { signal: 'FV-101_position', x: 300, y: 232 },
  { signal: 'FV-102_position', x: 272, y: 326 },
];

/** Chaves e válvula de alívio: só a tag; ativa, com o alarme e a prioridade dele (D50). As de nível ficam à
 * esquerda do tubulão, para o LT-101 forçado caber à direita. */
const SWITCHES: readonly { signal: string; x: number; y: number }[] = [
  { signal: 'PSH-101', x: 300, y: 96 },
  { signal: 'PSV-101_open', x: 512, y: 96 },
  { signal: 'LSHH-101', x: 304, y: 140 },
  { signal: 'LSLL-101', x: 304, y: 200 },
];

const LABELS: readonly { key: 'feedwater' | 'fuel' | 'steam'; x: number; y: number }[] = [
  { key: 'feedwater', x: 40, y: 310 },
  { key: 'fuel', x: 40, y: 380 },
  { key: 'steam', x: 730, y: 78 },
];

/** Instrumentos com detalhe (T07): os transmissores do desenho. */
export const caldeiraInstruments = MEASUREMENTS.map((m) => m.signal);

function at(x: number, y: number): CSSProperties {
  return {
    '--x': `${(x / stageWidth) * 100}%`,
    '--y': `${(y / stageHeight) * 100}%`,
  } as CSSProperties;
}

/** Tag sem o sufixo do sinal (FV-101_position → FV-101). */
function tagOf(signal: string): string {
  return signal.replace(/_.*$/, '');
}

export interface CaldeiraSynopticProps {
  welcome: WelcomeMessage;
  state: StateMessage;
  forced: readonly ForcedInputInfo[];
  alarms: readonly ActiveAlarm[];
  faults: readonly InstrumentFaultInfo[];
  /** Abre o detalhe do instrumento. */
  onOpen: (signal: string) => void;
}

/**
 * Sinóptico 2D da caldeira (T06, nível 2 da ISA-101): traço neutro e cor só para o anormal (alarme, forçado).
 * Medições com valor e unidade, barra de faixa nas variáveis controladas; um clique abre o detalhe.
 */
export function CaldeiraSynoptic({
  welcome,
  state,
  forced,
  alarms,
  faults,
  onOpen,
}: CaldeiraSynopticProps) {
  const { t, i18n } = useTranslation();
  const read = (name: string) => readSignal(welcome, state, name, i18n.language);
  const scenario = welcome.plant.scenarioId;
  const shortLabel = (signal: string) =>
    translateDynamic(t, `synoptic.${scenario}.shortLabels.${tagOf(signal)}`, '');
  const valueState = (signal: string): ValueState =>
    forced.some((f) => f.signal === signal)
      ? 'forced'
      : faultOf(faults, signal)
        ? 'fault'
        : 'normal';
  const alarmOf = (signal: string): AlarmPriority | undefined => {
    const alarm = alarms.find((a) => a.signal === signal);
    return alarm ? toAlarmPriority(alarm.priority) : undefined;
  };

  const level = read('LT-101');
  const levelFraction = level ? (fractionOfRange(level.si, level.info) ?? 0) : 0;
  const pumpRunning = (read('P-101_running')?.si ?? 0) >= 0.5;

  return (
    <div className="synoptic-scroll">
      <div className="synoptic" data-testid="synoptic">
        <svg
          className="synoptic__drawing"
          viewBox={`0 0 ${stageWidth} ${stageHeight}`}
          aria-hidden="true"
        >
          {/* Água de alimentação: P-101 → FV-101 → tubulão */}
          <path className="ui-sym__line" d="M40 302 H170" />
          <path className="ui-sym__line" d="M234 282 H420 V246" />
          {/* Combustível: FV-102 → queimador; tubulão ↔ fornalha */}
          <path className="ui-sym__line" d="M40 374 H400" />
          <path className="ui-sym__line" d="M500 250 V348" />
          {/* Vapor: tubulão → FV-103 → consumo */}
          <path className="ui-sym__line" d="M500 130 V70 H770" />

          <DrumSymbol x={380} y={130} width={240} height={120} level={levelFraction} />
          <PumpSymbol x={166} y={272} running={pumpRunning} />
          <ControlValveSymbol x={240} y={248} />
          <ControlValveSymbol x={212} y={340} />
          <ControlValveSymbol x={586} y={36} />
          <rect className="ui-sym__body" x={400} y={348} width={200} height={48} />
        </svg>

        <span className="synoptic__label synoptic__label--center" style={at(500, 138)}>
          {t('synoptic.caldeira.drumTag')}
        </span>
        <span className="synoptic__label synoptic__label--center" style={at(500, 362)}>
          {t('synoptic.caldeira.burner')}
        </span>
        {LABELS.map((label) => (
          <span key={label.key} className="synoptic__label" style={at(label.x, label.y)}>
            {t(`synoptic.caldeira.${label.key}`)}
          </span>
        ))}

        <div className="synoptic__item" style={at(150, 222)}>
          <TagValue
            tag="P-101"
            name={pumpRunning ? t('hmi.running') : t('hmi.stopped')}
            value=""
            data-testid="tag-P-101"
          />
        </div>

        {POSITIONS.map((p) => {
          const signal = read(p.signal);
          if (!signal) return null;
          return (
            <div key={p.signal} className="synoptic__item" style={at(p.x, p.y)}>
              <TagValue
                tag={tagOf(p.signal)}
                name={shortLabel(p.signal) || undefined}
                value={signal.text}
                unit={signal.info.unit}
                data-testid={`tag-${p.signal}`}
              />
            </div>
          );
        })}

        {SWITCHES.map((s) => {
          if (!read(s.signal)) return null;
          return (
            <div key={s.signal} className="synoptic__item" style={at(s.x, s.y)}>
              <TagValue
                tag={tagOf(s.signal)}
                value=""
                state={valueState(s.signal)}
                alarmPriority={alarmOf(s.signal)}
                data-testid={`tag-${s.signal}`}
              />
            </div>
          );
        })}

        {MEASUREMENTS.map((m) => {
          const signal = read(m.signal);
          if (!signal) return null;
          const { lrv, urv } = signal.info;
          // Forçado: mostra o que o mestre lê (o valor forçado, em engenharia), com a marca FORÇADO.
          const force = forced.find(
            (f) => f.signal === m.signal && f.area === ModbusAreas.inputRegister,
          );
          const shown = force ? force.value : signal.engineering;
          const bar =
            m.bar && lrv !== null && urv !== null
              ? {
                  value: shown,
                  min: lrv * signal.info.unitFactor,
                  max: urv * signal.info.unitFactor,
                }
              : undefined;
          return (
            <div key={m.signal} className="synoptic__item" style={at(m.x, m.y)}>
              <TagValue
                tag={m.signal}
                name={shortLabel(m.signal) || undefined}
                value={force ? formatNumber(i18n.language, shown) : signal.text}
                unit={signal.info.unit}
                state={valueState(m.signal)}
                alarmPriority={alarmOf(m.signal)}
                bar={bar}
                onOpen={() => onOpen(m.signal)}
                data-testid={`tag-${m.signal}`}
              />
            </div>
          );
        })}
      </div>
    </div>
  );
}
