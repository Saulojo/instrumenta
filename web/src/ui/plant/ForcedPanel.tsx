import { useTranslation } from 'react-i18next';
import { Button, Panel } from '../../design/components';
import type { ForcedInputInfo, WelcomeMessage } from '../../net/contracts.generated';
import { ModbusAreas } from '../../net/contracts.generated';
import { formatNumber, signalLabel } from '../format';

export interface ForcedPanelProps {
  welcome: WelcomeMessage;
  forced: readonly ForcedInputInfo[];
  disabled: boolean;
  onRelease: (area: string, signal: string) => void;
}

/**
 * Valores forçados (E04), no Processo: em destaque de estado anormal, para ninguém esquecer que o mestre lê um
 * valor que não é o da planta. Sem nada forçado, diz onde forçar.
 */
export function ForcedPanel({ welcome, forced, disabled, onRelease }: ForcedPanelProps) {
  const { t, i18n } = useTranslation();
  const unitOf = (signal: string) => welcome.outputs.find((o) => o.name === signal)?.unit ?? '';

  return (
    <Panel title={t('forced.heading')} headingLevel={2}>
      {forced.length === 0 ? (
        <p className="plant-side__empty">{t('hmi.forcedNone')}</p>
      ) : (
        <div className="plant-forced" data-testid="forced-panel">
          <ul className="plant-forced__list">
            {forced.map((f) => {
              const digital = f.area === ModbusAreas.discreteInput;
              const value = digital ? String(f.value) : formatNumber(i18n.language, f.value);
              const unit = digital ? '' : unitOf(f.signal);
              return (
                <li
                  key={`${f.area}-${f.signal}`}
                  className="plant-forced__item"
                  data-testid={`forced-${f.signal}`}
                  data-value={f.value}
                >
                  <span className="plant-forced__text">
                    {signalLabel(t, welcome.plant.scenarioId, f.signal)}:{' '}
                    <strong className="ui-value plant-forced__value">
                      {unit ? `${value} ${unit}` : value}
                    </strong>
                  </span>
                  <Button size="sm" disabled={disabled} onClick={() => onRelease(f.area, f.signal)}>
                    {t('forced.release')}
                  </Button>
                </li>
              );
            })}
          </ul>
          <p className="ui-field__hint">{t('forced.hint')}</p>
        </div>
      )}
    </Panel>
  );
}
