import { useTranslation } from 'react-i18next';
import { DrumSymbol, PumpSymbol } from '../../design/process';
import { translateDynamic } from '../format';

/**
 * Esquema fixo de um cenário (cartão do T03 e página inicial), feito com os símbolos de processo. É uma
 * ilustração, sem valores: os valores de verdade só existem na planta rodando no servidor (D01).
 */
export function ScenarioSketch({ scenarioId }: { scenarioId: string }) {
  const { t } = useTranslation();
  if (scenarioId !== 'caldeira') {
    return null;
  }
  return (
    <svg
      className="scenario-sketch"
      viewBox="0 0 320 200"
      role="img"
      aria-label={translateDynamic(t, `scenarios.sketch.${scenarioId}`, scenarioId)}
    >
      {/* Água de alimentação: entrada → bomba → tubulão */}
      <path className="ui-sym__line" d="M0 170 H14" />
      <path className="ui-sym__line" d="M78 150 H150 V130" />
      {/* Combustível → queimador */}
      <path className="ui-sym__line" d="M80 184 H140" />
      {/* Saída de vapor */}
      <path className="ui-sym__line" d="M200 60 V30 H300" />
      <DrumSymbol x={120} y={60} width={160} height={70} level={0.45} />
      <PumpSymbol x={10} y={140} running />
      {/* Queimador */}
      <rect className="ui-sym__body" x="140" y="168" width="110" height="30" />
    </svg>
  );
}
