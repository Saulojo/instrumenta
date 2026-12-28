import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Button,
  Checkbox,
  ChoiceGroup,
  Dialog,
  Field,
  Input,
  Notice,
  Select,
} from '../../design/components';
import {
  InstrumentFaults,
  type InjectionRequest,
  type LiveGroup,
  type ScenarioSummary,
} from '../../net/contracts.generated';
import { useAction } from '../account/useAction';
import { faultLabel } from '../faults';
import { apiErrorText, formatNumber, signalLabel, translateDynamic } from '../format';
import { parseDecimal } from '../plant/InstrumentFaceplate';

/** Durações oferecidas, em minutos de tempo simulado; vazio dura até ser retirada. */
const durations = ['', '5', '15', '30'];

export interface InjectDialogProps {
  scenario: ScenarioSummary;
  /** Grupo escolhido no cartão; nulo quando o diálogo abre para todas. */
  target: LiveGroup | null;
  /** Alunos ou equipes da atividade e quantos têm a planta em execução agora. */
  groups: number;
  running: number;
  onSubmit: (request: InjectionRequest) => Promise<void>;
  onClose: () => void;
}

/**
 * Injetar falha ou distúrbio (T19), numa planta ou em todas. Em todas, pede confirmação e diz quantas recebem
 * agora e quantas quando abrirem (D92; ISA-101 K1).
 */
export function InjectDialog({
  scenario,
  target,
  groups,
  running,
  onSubmit,
  onClose,
}: InjectDialogProps) {
  const { t, i18n } = useTranslation();
  const formId = useId();
  const action = useAction();
  const [scope, setScope] = useState<'one' | 'all'>(target ? 'one' : 'all');
  const [kind, setKind] = useState<'fault' | 'disturbance'>('fault');
  const [signal, setSignal] = useState(scenario.transmitters[0] ?? '');
  const [fault, setFault] = useState<string>(InstrumentFaults.openSensor);
  const [announced, setAnnounced] = useState(false);
  const [minutes, setMinutes] = useState('');
  const [input, setInput] = useState(scenario.disturbances[0]?.input ?? '');
  const [valueText, setValueText] = useState('');
  const [confirming, setConfirming] = useState(false);

  const disturbance = scenario.disturbances.find((d) => d.input === input);
  const factor = disturbance?.unitFactor ?? 1;
  const [min, max] = [(disturbance?.min ?? 0) * factor, (disturbance?.max ?? 0) * factor];
  const value = parseDecimal(valueText);
  const valueInvalid = value === null || value < Math.min(min, max) || value > Math.max(min, max);
  const number = (n: number) => formatNumber(i18n.language, n);
  const all = scope === 'all';
  const what =
    kind === 'fault'
      ? t('inject.whatFault', { fault: faultLabel(t, fault), tag: signal })
      : t('inject.whatDisturbance', {
          input: signalLabel(t, scenario.id, input),
          value: `${valueText} ${disturbance?.unit ?? ''}`.trim(),
        });

  async function send() {
    const base = { plantId: all ? null : (target?.plantId ?? null), announced: false };
    const none = { signal: null, fault: null, durationSeconds: null, input: null, value: null };
    const ok = await action.run(() =>
      onSubmit(
        kind === 'fault'
          ? {
              ...base,
              ...none,
              signal,
              fault,
              announced,
              durationSeconds: minutes ? Number(minutes) * 60 : null,
            }
          : { ...base, ...none, input, value: (value ?? 0) / factor },
      ),
    );
    if (ok) onClose();
    else setConfirming(false);
  }

  if (confirming) {
    return (
      <Dialog
        open
        onClose={onClose}
        title={t('inject.confirmTitle')}
        data-testid="inject-confirm"
        footer={
          <>
            <Button data-autofocus onClick={() => setConfirming(false)}>
              {t('inject.back')}
            </Button>
            <Button variant="primary" disabled={action.busy} onClick={() => void send()}>
              {t('inject.confirmYes')}
            </Button>
          </>
        }
      >
        <p>
          <strong>{what}</strong>
        </p>
        <p>{t('inject.confirmNow', { count: running })}</p>
        {groups > running && <p>{t('inject.confirmLater', { count: groups - running })}</p>}
      </Dialog>
    );
  }

  return (
    <Dialog
      open
      onClose={onClose}
      className="activity-dialog"
      title={t('inject.title')}
      data-testid="inject-dialog"
      footer={
        <>
          <Button onClick={onClose}>{t('common.cancel')}</Button>
          <Button type="submit" form={formId} variant="primary" disabled={action.busy}>
            {all ? t('inject.submitAll') : t('inject.submitOne')}
          </Button>
        </>
      }
    >
      <form
        id={formId}
        className="auth__form"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          if (kind === 'disturbance' && valueInvalid) return;
          if (all) setConfirming(true);
          else void send();
        }}
      >
        {action.error && <Notice live="alert">{apiErrorText(t, action.error)}</Notice>}
        {target && (
          <ChoiceGroup
            legend={t('inject.scope')}
            name="inject-scope"
            value={scope}
            choices={[
              { value: 'one', label: t('inject.onlyOne', { name: target.name }) },
              {
                value: 'all',
                label: t('inject.all', { count: groups }),
                testId: 'inject-scope-all',
              },
            ]}
            onChange={setScope}
          />
        )}
        {scenario.disturbances.length > 0 && (
          <ChoiceGroup
            legend={t('inject.what')}
            name="inject-kind"
            value={kind}
            choices={[
              { value: 'fault', label: t('inject.kindFault') },
              {
                value: 'disturbance',
                label: t('inject.kindDisturbance'),
                testId: 'inject-kind-disturbance',
              },
            ]}
            onChange={setKind}
          />
        )}
        {kind === 'fault' ? (
          <>
            <div className="class-row">
              <Field label={t('inject.instrument')}>
                <Select value={signal} onChange={(event) => setSignal(event.target.value)}>
                  {scenario.transmitters.map((tag) => (
                    <option key={tag} value={tag}>
                      {signalLabel(t, scenario.id, tag)}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label={t('faults.label')}>
                <Select value={fault} onChange={(event) => setFault(event.target.value)}>
                  {Object.values(InstrumentFaults).map((f) => (
                    <option key={f} value={f}>
                      {faultLabel(t, f)}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label={t('inject.duration')}>
                <Select value={minutes} onChange={(event) => setMinutes(event.target.value)}>
                  {durations.map((m) => (
                    <option key={m} value={m}>
                      {m ? t('inject.minutes', { count: Number(m) }) : t('inject.untilRemoved')}
                    </option>
                  ))}
                </Select>
              </Field>
            </div>
            <p className="ui-field__hint">{translateDynamic(t, `inject.help.${fault}`, '')}</p>
            <div>
              <Checkbox
                label={t('inject.announce')}
                checked={announced}
                data-testid="inject-announce"
                onChange={(event) => setAnnounced(event.target.checked)}
              />
              <p className="ui-field__hint">{t('inject.announceHint')}</p>
            </div>
          </>
        ) : (
          <div className="class-row">
            <Field label={t('inject.input')}>
              <Select value={input} onChange={(event) => setInput(event.target.value)}>
                {scenario.disturbances.map((d) => (
                  <option key={d.input} value={d.input}>
                    {signalLabel(t, scenario.id, d.input)}
                  </option>
                ))}
              </Select>
            </Field>
            <Field
              label={t('inject.value')}
              suffix={disturbance?.unit}
              hint={t('inject.valueRange', { min: number(min), max: number(max) })}
              error={valueText !== '' && valueInvalid ? t('inject.valueError') : undefined}
            >
              <Input
                mono
                required
                inputMode="decimal"
                value={valueText}
                data-testid="inject-value"
                onChange={(event) => setValueText(event.target.value)}
              />
            </Field>
          </div>
        )}
      </form>
    </Dialog>
  );
}
