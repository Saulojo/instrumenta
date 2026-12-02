import { useTranslation } from 'react-i18next';
import { Button, Chip } from '../../design/components';
import type { ScenarioIoSummary, ScenarioSummary } from '../../net/contracts.generated';
import { translateDynamic } from '../format';
import { ScenarioSketch } from './ScenarioSketch';

export interface ScenarioCardProps {
  scenario: ScenarioSummary;
  onOpen: (scenarioId: string) => void;
  /** Cartão completo (T03, com o resumo do mapa Modbus) ou compacto (página inicial). */
  variant?: 'full' | 'compact' | undefined;
  /** Nível do título (2 na página de cenários, 3 na página inicial). */
  headingLevel?: 2 | 3 | undefined;
}

const areas = ['coil', 'discrete-input', 'holding-register', 'input-register'] as const;
const tagKeys = ['loops', 'advanced', 'hart'] as const;

function areaCount(io: ScenarioIoSummary, area: (typeof areas)[number]): string {
  switch (area) {
    case 'coil':
      return String(io.coils);
    case 'discrete-input':
      return String(io.discreteInputs);
    case 'holding-register':
      return String(io.holdingRegisters);
    default:
      return io.diagnosticRegisters > 0
        ? `${io.inputRegisters} + ${io.diagnosticRegisters}`
        : String(io.inputRegisters);
  }
}

/** Cartão de um cenário: esquema, nome, descrição, etiquetas, mapa Modbus resumido e "Abrir planta". */
export function ScenarioCard({
  scenario,
  onOpen,
  variant = 'full',
  headingLevel = 2,
}: ScenarioCardProps) {
  const { t } = useTranslation();
  const Heading = `h${headingLevel}` as const;
  const name = translateDynamic(t, `scenarios.names.${scenario.id}`, scenario.id);
  const tags = tagKeys
    .map((key) => translateDynamic(t, `scenarios.tags.${scenario.id}.${key}`, ''))
    .filter(Boolean);
  return (
    <article
      className={`scenario-card scenario-card--${variant}`}
      data-scenario={scenario.id}
      aria-labelledby={`scenario-${scenario.id}-${variant}`}
    >
      <div className="scenario-card__sketch">
        <ScenarioSketch scenarioId={scenario.id} />
      </div>
      <div className="scenario-card__body">
        <Heading id={`scenario-${scenario.id}-${variant}`} className="scenario-card__name">
          {name}
        </Heading>
        <p className="scenario-card__description">
          {translateDynamic(t, `scenarios.descriptions.${scenario.id}`, '')}
        </p>
        {tags.length > 0 && (
          <ul className="scenario-card__tags">
            {tags.map((tag) => (
              <li key={tag}>
                <Chip>{tag}</Chip>
              </li>
            ))}
          </ul>
        )}
        {variant === 'full' && scenario.io && (
          <dl className="scenario-card__io" aria-label={t('scenarios.ioHeading')}>
            {areas.map((area) => (
              <div key={area} className="scenario-card__io-item">
                <dt className="ui-section-label">{t(`monitor.areas.${area}`)}</dt>
                <dd className="scenario-card__io-value">
                  <span className="ui-value">{scenario.io && areaCount(scenario.io, area)}</span>{' '}
                  <span className="scenario-card__io-note">
                    {translateDynamic(t, `scenarios.ioSummary.${scenario.id}.${area}`, '')}
                  </span>
                </dd>
              </div>
            ))}
          </dl>
        )}
        <div className="scenario-card__actions">
          <Button
            variant="primary"
            size={variant === 'full' ? 'lg' : 'md'}
            onClick={() => onOpen(scenario.id)}
            data-testid={`open-${scenario.id}`}
          >
            {t('scenarios.open')}
          </Button>
        </div>
      </div>
    </article>
  );
}
