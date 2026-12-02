import type { CSSProperties, ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { cx } from '../components/cx';
import { Mark } from '../components/Panel';
import { AlarmPriorityIcon, type AlarmPriority } from './Alarms';

/** Estado de uma medição: normal (cinza), forçada (magenta) ou em falha (ciano-escuro). */
export type ValueState = 'normal' | 'forced' | 'fault';

function percent(value: number, min: number, max: number): number {
  if (!(max > min) || !Number.isFinite(value)) {
    return 0;
  }
  return Math.min(100, Math.max(0, ((value - min) / (max - min)) * 100));
}

function vars(entries: Record<string, string>): CSSProperties {
  return entries as CSSProperties;
}

export interface RangeBarProps {
  value: number;
  min: number;
  max: number;
  /** Faixa normal (ao fundo, em cinza), nas mesmas unidades do valor. */
  normalLow?: number | undefined;
  normalHigh?: number | undefined;
  /** Nome acessível (ex.: "LT-101 · nível"). */
  label: string;
  /** Valor como deve ser lido (ex.: "0,512 m"). */
  valueText: string;
  /** Pequena (no sinóptico) ou grande (no detalhe do instrumento). */
  size?: 'sm' | 'lg' | undefined;
  /** Rótulos sob a barra, distribuídos de ponta a ponta (ex.: "0 m", "LSLL 0,30", "1,2 m"). */
  scale?: readonly ReactNode[] | undefined;
  className?: string | undefined;
}

/**
 * Barra de faixa (ISA-101 I2): o valor analógico com contexto, como um medidor (role="meter"). A faixa normal
 * fica em cinza ao fundo e o ponteiro em cor de texto; nada colorido no normal.
 */
export function RangeBar({
  value,
  min,
  max,
  normalLow,
  normalHigh,
  label,
  valueText,
  size = 'sm',
  scale,
  className,
}: RangeBarProps) {
  const start = normalLow === undefined ? null : percent(normalLow, min, max);
  const end = normalHigh === undefined ? null : percent(normalHigh, min, max);
  const band = start !== null || end !== null ? { from: start ?? 0, to: end ?? 100 } : null;
  return (
    <span className={cx('ui-range', size === 'lg' && 'ui-range--lg', className)}>
      <span
        className="ui-range__track"
        role="meter"
        aria-label={label}
        aria-valuemin={min}
        aria-valuemax={max}
        aria-valuenow={Math.min(max, Math.max(min, value))}
        aria-valuetext={valueText}
      >
        {band && (
          <span
            className="ui-range__band"
            style={vars({
              '--band-start': `${band.from}%`,
              '--band-width': `${band.to - band.from}%`,
            })}
          />
        )}
        <span
          className="ui-range__pointer"
          style={vars({ '--pos': `${percent(value, min, max)}%` })}
          data-testid="range-pointer"
        />
      </span>
      {scale && scale.length > 0 && (
        <span className="ui-range__scale" aria-hidden="true">
          {scale.map((item, index) => (
            <span key={index}>{item}</span>
          ))}
        </span>
      )}
    </span>
  );
}

export interface ValueTextProps {
  /** Número já formatado no idioma, com as casas fixas da grandeza (ISA-101 I1). */
  value: string;
  unit?: string | undefined;
  className?: string | undefined;
}

/** Valor em mono (dígitos de mesma largura) com a unidade depois, em peso normal. */
export function ValueText({ value, unit, className }: ValueTextProps) {
  return (
    <span className={cx('ui-value', className)}>
      {value}
      {unit && <span className="ui-value__unit"> {unit}</span>}
    </span>
  );
}

export interface TagValueProps {
  /** Tag do instrumento (ex.: "LT-101"). */
  tag: string;
  /** Nome curto (ex.: "nível"). */
  name?: string | undefined;
  /** Valor formatado; vazio nas chaves (só a tag e, ativa, o alarme). */
  value: string;
  unit?: string | undefined;
  state?: ValueState | undefined;
  /** Alarme ativo ligado a este ponto: fundo da prioridade e o indicador antes da tag. */
  alarmPriority?: AlarmPriority | undefined;
  /** Barra de faixa sob o valor (só nas variáveis controladas, ISA-101 I2). */
  bar?: Omit<RangeBarProps, 'size' | 'label' | 'valueText'> | undefined;
  /** Abre o detalhe do instrumento (vira botão). */
  onOpen?: (() => void) | undefined;
  /** Nome acessível do botão; o padrão é tag, nome e valor. */
  openLabel?: string | undefined;
  className?: string | undefined;
  'data-testid'?: string | undefined;
}

/**
 * Etiqueta de medição no sinóptico (T06): tag, valor e unidade; barra opcional; FORÇADO ou FALHA escritos
 * (nunca só a cor). Com onOpen, é um botão que abre o detalhe do instrumento (T07).
 */
export function TagValue({
  tag,
  name,
  value,
  unit,
  state = 'normal',
  alarmPriority,
  bar,
  onOpen,
  openLabel,
  className,
  ...rest
}: TagValueProps) {
  const { t } = useTranslation();
  const label = name ? `${tag} · ${name}` : tag;
  const valueText = unit ? `${value} ${unit}` : value;
  const classes = cx(
    'ui-tag',
    state !== 'normal' && `ui-tag--${state}`,
    state === 'normal' && alarmPriority && `ui-tag--alarm-${alarmPriority}`,
    className,
  );
  const body = (
    <>
      <span className="ui-tag__label">
        {alarmPriority && <AlarmPriorityIcon priority={alarmPriority} size={14} />}
        {label}
      </span>
      {value !== '' && (
        <span className="ui-tag__value">
          {value}
          {unit && <span className="ui-tag__unit"> {unit}</span>}
        </span>
      )}
      {bar && <RangeBar {...bar} label={label} valueText={valueText} />}
      {state === 'forced' && <Mark kind="forced">{t('monitor.forced')}</Mark>}
      {state === 'fault' && <Mark kind="fault">{t('hmi.faultMark')}</Mark>}
    </>
  );
  const data = {
    'data-testid': rest['data-testid'],
    'data-signal': tag,
    'data-state': state,
  };
  return onOpen ? (
    <button type="button" className={classes} onClick={onOpen} aria-label={openLabel} {...data}>
      {body}
    </button>
  ) : (
    <span className={classes} {...data}>
      {body}
    </span>
  );
}
