import { useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { Button, Dialog, Field, Input, Select } from '../../design/components';
import {
  createPlant,
  deletePlant,
  errorCode,
  fetchPlants,
  type PlantCreateOptions,
} from '../../net/api';
import {
  AccountsStatuses,
  AnalogFormats,
  ApiErrorCodes,
  type PlantSummary,
} from '../../net/contracts.generated';
import { useSession } from '../../net/session';
import { AppLink } from '../AppLink';
import { apiErrorText, translateDynamic } from '../format';
import { loginLink, plantsPath, scenariosPath } from '../links';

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
 * porta Modbus livre). Com conta, a planta é salva e tem nome; o visitante vê o prazo e, se já tem uma planta neste
 * navegador, pode ir para ela ou trocá-la.
 */
export function CreatePlantDialog({
  scenarioId,
  open,
  onClose,
  onCreated,
  create = createPlant,
}: CreatePlantDialogProps) {
  const { t } = useTranslation();
  const session = useSession();
  const signedIn = Boolean(session?.account);
  const [step, setStep] = useState<Step>({ kind: 'form' });
  const [format, setFormat] = useState<string>(AnalogFormats.counts27648);
  const [unitIdText, setUnitIdText] = useState('1');
  const [unitIdInvalid, setUnitIdInvalid] = useState(false);
  const scenarioName = translateDynamic(t, `scenarios.names.${scenarioId}`, scenarioId);
  const [name, setName] = useState(scenarioName);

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
      const plantName = name.trim() || scenarioName;
      onCreated(await create(scenarioId, { format, unitId, ...(signedIn && { name: plantName }) }));
    } catch (error) {
      setStep({ kind: 'error', code: errorCode(error) });
    }
  }

  /** O visitante já tem uma planta neste navegador: vai para ela ou a encerra e abre a nova. */
  async function resolveExisting(end: boolean) {
    setStep({ kind: 'opening' });
    try {
      const existing = (await fetchPlants()).find((plant) => !plant.saved);
      if (existing && !end) {
        onCreated(existing);
        return;
      }
      if (existing) await deletePlant(existing.id);
      await submit();
    } catch (error) {
      setStep({ kind: 'error', code: errorCode(error) });
    }
  }

  const errorIs = (...codes: string[]) => step.kind === 'error' && codes.includes(step.code);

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
        ) : errorIs(ApiErrorCodes.visitorPlantLimit) ? (
          <>
            <Button onClick={() => void resolveExisting(true)} data-testid="end-existing">
              {t('createPlant.endExisting')}
            </Button>
            <Button
              variant="primary"
              onClick={() => void resolveExisting(false)}
              data-testid="open-existing"
            >
              {t('createPlant.openExisting')}
            </Button>
          </>
        ) : errorIs(ApiErrorCodes.accountPlantLimit, ApiErrorCodes.accountRunningLimit) ? (
          <>
            <Button onClick={close}>{t('createPlant.backToScenarios')}</Button>
            <AppLink to={plantsPath} className="ui-button ui-button--primary">
              {t('nav.myPlants')}
            </AppLink>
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
          {signedIn && (
            <Field label={t('createPlant.name')} hint={t('createPlant.nameHint')}>
              <Input
                value={name}
                maxLength={80}
                onChange={(event) => setName(event.target.value)}
                data-testid="create-plant-name"
              />
            </Field>
          )}
          {session && !signedIn && (
            <p className="create-plant__visitor" data-testid="visitor-notice">
              {session.accounts === AccountsStatuses.disabled ? (
                t('home.visitorLimit')
              ) : (
                <Trans
                  i18nKey="createPlant.visitorNotice"
                  components={{
                    strong: <strong />,
                    login: <AppLink to={loginLink(scenariosPath)}>{null}</AppLink>,
                  }}
                />
              )}
            </p>
          )}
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
