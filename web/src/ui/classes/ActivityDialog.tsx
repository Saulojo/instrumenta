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
  AnalogFormats,
  InstrumentFaults,
  type ActivityInfo,
  type ActivityRequest,
  type ScenarioSummary,
} from '../../net/contracts.generated';
import { useAction } from '../account/useAction';
import { faultLabel } from '../faults';
import { apiErrorText, signalLabel, translateDynamic } from '../format';

/** Data e hora de um campo `datetime-local`, no fuso de quem usa. */
export function toLocalInput(utc: string | null): string {
  if (!utc) return '';
  const date = new Date(utc);
  const two = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}T${two(date.getHours())}:${two(date.getMinutes())}`;
}

const fromLocalInput = (text: string) => (text ? new Date(text).toISOString() : null);

export interface ActivityDialogProps {
  scenarios: readonly ScenarioSummary[];
  /** Atividade a editar; sem ela, o diálogo cria uma. */
  activity?: ActivityInfo | undefined;
  onSubmit: (request: ActivityRequest) => Promise<void>;
  onClose: () => void;
}

/**
 * Nova atividade ou edição (T17): cenário, uma planta por aluno ou por equipe, configuração inicial, falha
 * inicial e prazo. Depois que alguma planta foi aberta, só mudam o nome e as datas.
 */
export function ActivityDialog({ scenarios, activity, onSubmit, onClose }: ActivityDialogProps) {
  const { t } = useTranslation();
  const formId = useId();
  const action = useAction();
  const started = (activity?.plants ?? 0) > 0;
  const [name, setName] = useState(activity?.name ?? '');
  const [scenarioId, setScenarioId] = useState(activity?.scenarioId ?? scenarios[0]?.id ?? '');
  const [group, setGroup] = useState<'student' | 'team'>(activity?.perTeam ? 'team' : 'student');
  const [format, setFormat] = useState<string>(activity?.format ?? AnalogFormats.counts27648);
  const [watchdog, setWatchdog] = useState(activity?.watchdogEnabled ?? false);
  const [diagnostics, setDiagnostics] = useState(activity?.diagnosticsEnabled ?? true);
  const [signal, setSignal] = useState(activity?.initialFault?.signal ?? '');
  const [fault, setFault] = useState<string>(
    activity?.initialFault?.fault ?? InstrumentFaults.openSensor,
  );
  const [announced, setAnnounced] = useState(activity?.initialFault?.announced ?? false);
  const [opens, setOpens] = useState(toLocalInput(activity?.opensUtc ?? null));
  const [closes, setCloses] = useState(toLocalInput(activity?.closesUtc ?? null));
  const transmitters = scenarios.find((s) => s.id === scenarioId)?.transmitters ?? [];

  return (
    <Dialog
      open
      onClose={onClose}
      className="activity-dialog"
      title={activity ? t('classes.activity.editTitle') : t('classes.activity.newTitle')}
      data-testid="activity-dialog"
      footer={
        <>
          <Button onClick={onClose}>{t('common.cancel')}</Button>
          <Button type="submit" form={formId} variant="primary" disabled={action.busy}>
            {activity ? t('common.save') : t('classes.activity.create')}
          </Button>
        </>
      }
    >
      <form
        id={formId}
        className="auth__form"
        onSubmit={(event) => {
          event.preventDefault();
          void action
            .run(() =>
              onSubmit({
                name: name.trim(),
                scenarioId,
                perTeam: group === 'team',
                format,
                watchdogEnabled: watchdog,
                diagnosticsEnabled: diagnostics,
                initialFault: signal ? { signal, fault, announced } : null,
                opensUtc: fromLocalInput(opens),
                closesUtc: fromLocalInput(closes),
              }),
            )
            .then((ok) => ok && onClose());
        }}
      >
        {action.error && <Notice live="alert">{apiErrorText(t, action.error)}</Notice>}
        <Field label={t('classes.activity.name')}>
          <Input
            required
            maxLength={80}
            data-autofocus
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
        </Field>
        <div className="class-row">
          <Field label={t('classes.activity.opens')} hint={t('classes.activity.opensHint')}>
            <Input
              type="datetime-local"
              value={opens}
              onChange={(event) => setOpens(event.target.value)}
            />
          </Field>
          <Field label={t('classes.activity.closes')} hint={t('classes.activity.closesHint')}>
            <Input
              type="datetime-local"
              value={closes}
              min={opens || undefined}
              onChange={(event) => setCloses(event.target.value)}
            />
          </Field>
        </div>
        {started && <Notice live="none">{t('classes.activity.startedHint')}</Notice>}
        <Field label={t('classes.activity.scenario')}>
          <Select
            value={scenarioId}
            disabled={started}
            onChange={(event) => {
              setScenarioId(event.target.value);
              setSignal('');
            }}
          >
            {scenarios.map((s) => (
              <option key={s.id} value={s.id}>
                {translateDynamic(t, `scenarios.names.${s.id}`, s.id)}
              </option>
            ))}
          </Select>
        </Field>
        <ChoiceGroup
          legend={t('classes.activity.onePlantFor')}
          name="activity-group"
          value={group}
          disabled={started}
          choices={[
            { value: 'student', label: t('classes.activity.eachStudent') },
            {
              value: 'team',
              label: t('classes.activity.eachTeam'),
              description: t('classes.activity.eachTeamHint'),
              testId: 'activity-per-team',
            },
          ]}
          onChange={setGroup}
        />
        <Field label={t('settings.format')}>
          <Select
            value={format}
            disabled={started}
            onChange={(event) => setFormat(event.target.value)}
          >
            {Object.values(AnalogFormats).map((f) => (
              <option key={f} value={f}>
                {translateDynamic(t, `settings.values.format.${f}`, f)}
              </option>
            ))}
          </Select>
        </Field>
        <Checkbox
          label={t('classes.activity.watchdog')}
          checked={watchdog}
          disabled={started}
          onChange={(event) => setWatchdog(event.target.checked)}
        />
        <div>
          <Checkbox
            label={t('classes.activity.diagnostics')}
            checked={diagnostics}
            disabled={started}
            data-testid="activity-diagnostics"
            onChange={(event) => setDiagnostics(event.target.checked)}
          />
          <p className="ui-field__hint">{t('classes.activity.diagnosticsHint')}</p>
        </div>
        <div className="class-row">
          <Field label={t('classes.activity.initialFault')}>
            <Select
              value={signal}
              disabled={started}
              data-testid="activity-fault-signal"
              onChange={(event) => setSignal(event.target.value)}
            >
              <option value="">{t('classes.activity.noFault')}</option>
              {transmitters.map((tag) => (
                <option key={tag} value={tag}>
                  {signalLabel(t, scenarioId, tag)}
                </option>
              ))}
            </Select>
          </Field>
          {signal && (
            <Field label={t('faults.label')}>
              <Select
                value={fault}
                disabled={started}
                onChange={(event) => setFault(event.target.value)}
              >
                {Object.values(InstrumentFaults).map((f) => (
                  <option key={f} value={f}>
                    {faultLabel(t, f)}
                  </option>
                ))}
              </Select>
            </Field>
          )}
        </div>
        {signal && (
          <Checkbox
            label={t('inject.announce')}
            checked={announced}
            disabled={started}
            onChange={(event) => setAnnounced(event.target.checked)}
          />
        )}
      </form>
    </Dialog>
  );
}
