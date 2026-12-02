import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, Dialog, Field, Input, Select } from '../../design/components';
import { ApiRequestError, createPlant, type PlantCreateOptions } from '../../net/api';
import { AnalogFormats, type PlantSummary } from '../../net/contracts.generated';
import { apiErrorText, translateDynamic } from '../format';

type Step = { kind: 'form' } | { kind: 'opening' } | { kind: 'error'; code: string };

export interface CreatePlantDialogProps {
  scenarioId: string;
  open: boolean;
  onClose: () => void;
  onCreated: (plant: PlantSummary) => void;
  /** Substituível nos testes. */
  create?: ((scenarioId: string, options: PlantCreateOptions) => Promise<PlantSummary>) | undefined;
}

const formats = [
  AnalogFormats.counts27648,
  AnalogFormats.counts10000,
  AnalogFormats.counts32767,
  AnalogFormats.float32,
] as const;

/** Unit ID digitado, se for um inteiro de 1 a 255. */
export function parseUnitId(text: string): number | null {
  const trimmed = text.trim();
  if (!/^\d{1,3}$/.test(trimmed)) {
    return null;
  }
  const value = Number(trimmed);
  return value >= 1 && value <= 255 ? value : null;
}

/**
 * Criar e abrir planta (T04): comunicação com o mestre opcional (formato analógico e Unit ID, que podem mudar
 * depois), "abrindo…" enquanto o servidor reserva a porta, e erro com o que fazer (E07: servidor lotado ou sem
 * porta Modbus livre).
 */
export function CreatePlantDialog({
  scenarioId,
  open,
  onClose,
  onCreated,
  create = createPlant,
}: CreatePlantDialogProps) {
  const { t } = useTranslation();
  const [step, setStep] = useState<Step>({ kind: 'form' });
  const [format, setFormat] = useState<string>(AnalogFormats.counts27648);
  const [unitIdText, setUnitIdText] = useState('1');
  const [unitIdInvalid, setUnitIdInvalid] = useState(false);
  const scenarioName = translateDynamic(t, `scenarios.names.${scenarioId}`, scenarioId);

  function close() {
    setStep({ kind: 'form' });
    onClose();
  }

  async function submit() {
    const unitId = parseUnitId(unitIdText);
    if (unitId === null) {
      setUnitIdInvalid(true);
      return;
    }
    setUnitIdInvalid(false);
    setStep({ kind: 'opening' });
    try {
      onCreated(await create(scenarioId, { format, unitId }));
    } catch (error) {
      setStep({ kind: 'error', code: error instanceof ApiRequestError ? error.code : 'network' });
    }
  }

  const title =
    step.kind === 'opening'
      ? t('createPlant.opening')
      : step.kind === 'error'
        ? t('createPlant.failedTitle')
        : t('scenarios.open');

  return (
    <Dialog
      open={open}
      onClose={step.kind === 'opening' ? () => {} : close}
      hideClose={step.kind === 'opening'}
      title={title}
      data-testid="create-plant-dialog"
      footer={
        step.kind === 'form' ? (
          <>
            <Button onClick={close}>{t('common.cancel')}</Button>
            <Button
              variant="primary"
              onClick={() => void submit()}
              data-testid="create-plant-submit"
            >
              {t('scenarios.open')}
            </Button>
          </>
        ) : step.kind === 'error' ? (
          <>
            <Button onClick={close}>{t('createPlant.backToScenarios')}</Button>
            <Button variant="primary" onClick={() => void submit()}>
              {t('common.tryAgain')}
            </Button>
          </>
        ) : undefined
      }
    >
      {step.kind === 'form' && (
        <div className="create-plant">
          <p className="create-plant__scenario">{scenarioName}</p>
          <details className="create-plant__details">
            <summary className="create-plant__summary">{t('createPlant.communication')}</summary>
            <div className="create-plant__fields">
              <Field label={t('settings.format')}>
                <Select
                  value={format}
                  onChange={(event) => setFormat(event.target.value)}
                  data-testid="create-plant-format"
                >
                  {formats.map((value) => {
                    const name = t(`settings.values.format.${value}`);
                    return (
                      <option key={value} value={value}>
                        {value === AnalogFormats.counts27648
                          ? t('createPlant.formatDefault', { format: name })
                          : name}
                      </option>
                    );
                  })}
                </Select>
              </Field>
              <Field
                label={t('settings.unitId')}
                hint={t('createPlant.unitIdHint')}
                error={unitIdInvalid ? t('createPlant.unitIdError') : undefined}
              >
                <Input
                  mono
                  inputMode="numeric"
                  className="create-plant__unit-id"
                  value={unitIdText}
                  onChange={(event) => setUnitIdText(event.target.value)}
                  data-testid="create-plant-unit-id"
                />
              </Field>
            </div>
          </details>
        </div>
      )}
      {step.kind === 'opening' && (
        <p className="create-plant__progress" role="status">
          <span className="create-plant__spinner" aria-hidden="true" />
          {t('createPlant.reservingPort')}
        </p>
      )}
      {step.kind === 'error' && (
        <p role="alert" data-testid="create-plant-error">
          {apiErrorText(t, step.code)}
        </p>
      )}
    </Dialog>
  );
}
