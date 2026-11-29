import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Panel } from '../../design/components';
import type { StateMessage, WelcomeMessage } from '../../net/contracts.generated';
import { engineeringValue, formatNumber, signalLabel } from '../format';

export interface DisturbancePanelProps {
  welcome: WelcomeMessage;
  state: StateMessage;
  disabled: boolean;
  onChange(input: string, value: number): void;
}

/**
 * Distúrbios da seção `hmi` do cenário (D39), como controles deslizantes em unidade de engenharia. Cada
 * movimento vai ao servidor; até o estado da planta mostrar o valor pedido, o controle mostra o pedido.
 * Continuam valendo com a planta pausada (E05).
 */
export function DisturbancePanel({ welcome, state, disabled, onChange }: DisturbancePanelProps) {
  const { t, i18n } = useTranslation();
  const [requested, setRequested] = useState<Record<string, number>>({});

  if (welcome.disturbances.length === 0) return null;

  return (
    <Panel title={t('disturbances.heading')} headingLevel={2}>
      <div className="plant-disturbances">
        {welcome.disturbances.map((disturbance) => {
          const index = welcome.inputs.findIndex((i) => i.name === disturbance.input);
          const current = state.inputs[index] ?? disturbance.min;
          const pending = requested[disturbance.input];
          // O estado vem em float32: compara com folga.
          const reached =
            pending === undefined ||
            Math.abs(current - pending) <= 1e-5 * Math.max(1, Math.abs(pending));
          const shown = engineeringValue(reached ? current : pending, disturbance);
          const min = engineeringValue(disturbance.min, disturbance);
          const max = engineeringValue(disturbance.max, disturbance);
          const id = `disturbance-${disturbance.input}`;

          return (
            <div key={disturbance.input} className="plant-disturbance">
              <label htmlFor={id} className="ui-field__label">
                {signalLabel(t, welcome.plant.scenarioId, disturbance.input)}
              </label>
              <div className="plant-disturbance__row">
                <input
                  id={id}
                  type="range"
                  className="plant-disturbance__range"
                  min={Math.min(min, max)}
                  max={Math.max(min, max)}
                  step={Math.abs(max - min) / 100}
                  value={shown}
                  disabled={disabled}
                  data-testid={id}
                  onChange={(event) => {
                    const si = Number(event.target.value) / disturbance.unitFactor;
                    setRequested((r) => ({ ...r, [disturbance.input]: si }));
                    onChange(disturbance.input, si);
                  }}
                />
                <output
                  htmlFor={id}
                  className="ui-value plant-disturbance__value"
                  data-testid={`${id}-value`}
                  data-value={current}
                >
                  {formatNumber(i18n.language, shown)} {disturbance.unit}
                </output>
              </div>
            </div>
          );
        })}
        <p className="ui-field__hint">{t('hmi.disturbancesHint')}</p>
      </div>
    </Panel>
  );
}
