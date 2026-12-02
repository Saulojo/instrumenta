import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { cx } from '../components/cx';

/** Prioridade de alarme (D50): 1 é a mais alta, 3 a mais baixa. */
export type AlarmPriority = 1 | 2 | 3;

/** Converte a prioridade vinda do servidor; valor fora da faixa vira 1 (nunca esconder um alarme). */
export function toAlarmPriority(value: number): AlarmPriority {
  return value === 2 || value === 3 ? value : 1;
}

export interface AlarmPriorityIconProps {
  priority: AlarmPriority;
  /** Altura em px (a largura acompanha). */
  size?: number | undefined;
  /** Nome acessível; o padrão é "Prioridade N". Vazio deixa o ícone decorativo (o texto já diz a prioridade). */
  label?: string | undefined;
  className?: string | undefined;
}

/**
 * Indicador de prioridade de alarme (D50, ISA-101): cor, forma e número juntos, para nunca depender só da cor.
 * Círculo com 1 (vermelho), triângulo com 2 (laranja), quadrado com 3 (amarelo).
 */
export function AlarmPriorityIcon({
  priority,
  size = 24,
  label,
  className,
}: AlarmPriorityIconProps) {
  const { t } = useTranslation();
  const name = label ?? t('alarms.priority', { priority });
  const a11y = name
    ? ({ role: 'img', 'aria-label': name } as const)
    : ({ 'aria-hidden': true } as const);
  return (
    <svg
      className={cx('ui-priority', `ui-priority--${priority}`, className)}
      width={(size * 32) / 30}
      height={size}
      viewBox="0 0 32 30"
      data-priority={priority}
      {...a11y}
    >
      {priority === 1 && <circle className="ui-priority__shape" cx="16" cy="15" r="13" />}
      {priority === 2 && <path className="ui-priority__shape" d="M16 2 L30 28 H2 Z" />}
      {priority === 3 && (
        <rect className="ui-priority__shape" x="3" y="2" width="26" height="26" rx="2" />
      )}
      <text className="ui-priority__number" x="16" y={priority === 2 ? 24 : 20}>
        {priority}
      </text>
    </svg>
  );
}

export interface AlarmItem {
  /** Identificador estável (o sinal do alarme). */
  id: string;
  priority: AlarmPriority;
  /** Tag e descrição (ex.: "LSHH-101 · Nível muito alto"). */
  title: ReactNode;
  /** Consequência ou causa (ex.: "LT-101 está forçado"). */
  detail?: ReactNode | undefined;
  /** Quando entrou (ex.: "desde t = 1 276,9 s"). */
  since: ReactNode;
}

export interface AlarmBandProps {
  alarms: readonly AlarmItem[];
  className?: string | undefined;
}

/**
 * Faixa de alarmes no topo da IHM (E03): a mais alta prioridade primeiro e, na mesma prioridade, a mais antiga.
 * Sem alarme, uma linha neutra. Sem piscar (o sistema não tem reconhecimento de alarme).
 */
export function AlarmBand({ alarms, className }: AlarmBandProps) {
  const { t } = useTranslation();
  const sorted = [...alarms].sort((a, b) => a.priority - b.priority);
  return (
    <section className={cx('ui-alarms', className)} aria-label={t('alarms.list')}>
      {sorted.length === 0 ? (
        <p className="ui-alarms__empty" data-testid="alarms-none">
          <span className="ui-section-label">{t('alarms.list')}</span>
          <span>{t('alarms.none')}</span>
        </p>
      ) : (
        <ul className="ui-alarms__list" aria-live="polite">
          {sorted.map((alarm) => (
            <li
              key={alarm.id}
              className={cx('ui-alarm-row', `ui-alarm-row--p${alarm.priority}`)}
              data-alarm={alarm.id}
              data-priority={alarm.priority}
            >
              <AlarmPriorityIcon priority={alarm.priority} />
              <span className="ui-alarm-row__text">
                <strong>{alarm.title}</strong>
                {alarm.detail && <span className="ui-alarm-row__detail"> · {alarm.detail}</span>}
              </span>
              <span className="ui-alarm-row__state">{t('alarms.state')}</span>
              <span className="ui-alarm-row__since">{alarm.since}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
