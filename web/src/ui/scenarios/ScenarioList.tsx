import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Notice } from '../../design/components';
import type { PlantCreateOptions } from '../../net/api';
import type { PlantSummary, ScenarioSummary } from '../../net/contracts.generated';
import { apiErrorText } from '../format';
import { navigate, plantPath } from '../navigation';
import { CreatePlantDialog } from './CreatePlantDialog';
import { ScenarioCard } from './ScenarioCard';
import { useScenarios } from './useScenarios';

export interface ScenarioListProps {
  variant?: 'full' | 'compact' | undefined;
  headingLevel?: 2 | 3 | undefined;
  /** Substituíveis nos testes. */
  load?: ((signal: AbortSignal) => Promise<ScenarioSummary[]>) | undefined;
  create?: ((scenarioId: string, options: PlantCreateOptions) => Promise<PlantSummary>) | undefined;
  onCreated?: ((plant: PlantSummary) => void) | undefined;
}

/** Cenários do servidor em cartões; "Abrir planta" abre o diálogo de criar planta (T04). */
export function ScenarioList({
  variant = 'full',
  headingLevel = 2,
  load,
  create,
  onCreated = (plant) => navigate(plantPath(plant.id)),
}: ScenarioListProps) {
  const { t } = useTranslation();
  const state = useScenarios(load);
  const [opening, setOpening] = useState<string | null>(null);

  return (
    <div className="scenario-list">
      {state.kind === 'loading' && <p role="status">{t('scenarios.loading')}</p>}
      {state.kind === 'error' && <Notice live="alert">{apiErrorText(t, state.code)}</Notice>}
      {state.kind === 'ok' && state.scenarios.length === 0 && <p>{t('scenarios.empty')}</p>}
      {state.kind === 'ok' &&
        state.scenarios.map((scenario) => (
          <ScenarioCard
            key={scenario.id}
            scenario={scenario}
            variant={variant}
            headingLevel={headingLevel}
            onOpen={setOpening}
          />
        ))}
      {opening && (
        <CreatePlantDialog
          key={opening}
          scenarioId={opening}
          open
          onClose={() => setOpening(null)}
          onCreated={onCreated}
          create={create}
        />
      )}
    </div>
  );
}
