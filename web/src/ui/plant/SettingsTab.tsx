import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import {
  Button,
  Checkbox,
  ChoiceGroup,
  Field,
  Input,
  Select,
  useToast,
} from '../../design/components';
import {
  AnalogFormats,
  MasterPolicies,
  WordOrders,
  type PlantSettingsInfo,
  type SettingsMessage,
  type WelcomeMessage,
} from '../../net/contracts.generated';
import type { SettingsChanges } from '../../net/plantStore';
import { formatNumber, translateDynamic } from '../format';
import { settingValue } from '../logText';
import { parseDecimal } from './InstrumentFaceplate';
import { transmitters } from './signals';

const FORMATS = Object.values(AnalogFormats);
const ORDERS = Object.values(WordOrders);
const POLICIES = Object.values(MasterPolicies);

/** Valor no topo da faixa (20 mA) em cada formato de contagens: o próprio fundo de escala do formato. */
const fullScale: Partial<Record<string, number>> = {
  counts27648: 27648,
  counts10000: 10000,
  counts32767: 32767,
};

/** Rascunho da tela: o que o usuário está editando, ainda não enviado. */
export type SettingsDraft = Omit<PlantSettingsInfo, 'unitId' | 'watchdogTimeoutSeconds'> & {
  unitId: string;
  watchdogTimeoutSeconds: string;
};

function toDraft(settings: PlantSettingsInfo): SettingsDraft {
  return {
    ...settings,
    unitId: String(settings.unitId),
    watchdogTimeoutSeconds: String(settings.watchdogTimeoutSeconds),
  };
}

/** Unit ID válido (inteiro de 1 a 255) ou nulo. */
function parseUnitId(text: string): number | null {
  const value = Number(text.trim());
  return text.trim() !== '' && Number.isInteger(value) && value >= 1 && value <= 255 ? value : null;
}

/** Só os campos que mudaram; nulo se algum número for inválido. */
export function settingsChanges(
  current: PlantSettingsInfo,
  draft: SettingsDraft,
  maxTimeout: number,
): SettingsChanges | null {
  const unitId = parseUnitId(draft.unitId);
  const timeout = parseDecimal(draft.watchdogTimeoutSeconds);
  if (unitId === null) return null;
  if (timeout === null || timeout <= 0 || timeout > maxTimeout) return null;

  const changes: SettingsChanges = {};
  if (draft.format !== current.format) changes.format = draft.format;
  if (draft.wordOrder !== current.wordOrder) changes.wordOrder = draft.wordOrder;
  if (draft.watchdogEnabled !== current.watchdogEnabled)
    changes.watchdogEnabled = draft.watchdogEnabled;
  if (timeout !== current.watchdogTimeoutSeconds) changes.watchdogTimeoutSeconds = timeout;
  if (draft.diagnosticsEnabled !== current.diagnosticsEnabled)
    changes.diagnosticsEnabled = draft.diagnosticsEnabled;
  if (unitId !== current.unitId) changes.unitId = unitId;
  if (draft.masterPolicy !== current.masterPolicy) changes.masterPolicy = draft.masterPolicy;
  return changes;
}

/** O rascunho sobre as configurações novas: fica o que a pessoa mudou em relação às de antes; o resto acompanha. */
export function rebaseDraft(
  draft: SettingsDraft,
  before: SettingsDraft,
  after: SettingsDraft,
): SettingsDraft {
  const edited = Object.entries(draft).filter(
    ([key, value]) => value !== before[key as keyof SettingsDraft],
  );
  return { ...after, ...Object.fromEntries(edited) };
}

/** Se as configurações já valem o que foi pedido. */
function applied(current: PlantSettingsInfo, changes: SettingsChanges): boolean {
  return Object.entries(changes).every(
    ([key, value]) => current[key as keyof PlantSettingsInfo] === value,
  );
}

export interface SettingsTabProps {
  welcome: WelcomeMessage;
  settings: SettingsMessage;
  disabled: boolean;
  onApply: (changes: SettingsChanges) => void;
}

function Section({
  id,
  title,
  description,
  children,
}: {
  id: string;
  title: string;
  description: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="settings-section" aria-labelledby={id}>
      <div className="settings-section__text">
        <h3 id={id} className="settings-section__title">
          {title}
        </h3>
        <p className="settings-section__description">{description}</p>
      </div>
      <div className="settings-section__control">{children}</div>
    </section>
  );
}

/**
 * Configurações da planta (T08): formato analógico com exemplo, Unit ID, watchdog, mestres permitidos e bloco
 * de diagnóstico. As mudanças só vão ao servidor em "Aplicar", na barra fixa embaixo, que lista o que mudou;
 * quando o servidor confirma, um aviso diz o que passou a valer.
 */
export function SettingsTab({ welcome, settings, disabled, onApply }: SettingsTabProps) {
  const { t, i18n } = useTranslation();
  const toast = useToast();
  const current = settings.settings;
  const [draft, setDraft] = useState<SettingsDraft>(() => toDraft(current));
  const [base, setBase] = useState<PlantSettingsInfo>(current);
  const [sent, setSent] = useState<SettingsChanges | null>(null);
  // Aviso de "aplicado" pendente; o efeito o mostra uma vez (o objeto novo é o sinal).
  const [notice, setNotice] = useState<{ text: string } | null>(null);
  const shown = useRef<{ text: string } | null>(null);

  useEffect(() => {
    if (notice && shown.current !== notice) {
      shown.current = notice;
      toast.show(notice.text);
    }
  }, [notice, toast]);

  // As configurações mudaram (por este navegador ou por outra pessoa): a tela mostra o que passou a valer, sem perder
  // os campos que a pessoa mexeu e ainda não aplicou.
  if (base !== current) {
    setBase(current);
    setDraft(rebaseDraft(draft, toDraft(base), toDraft(current)));
    if (sent && applied(current, sent)) {
      setSent(null);
      const entries = Object.entries(sent);
      const [first] = entries;
      setNotice({
        text:
          entries.length === 1 && first
            ? t('settings.applied', {
                setting: translateDynamic(t, `log.settings.${first[0]}`, first[0]),
                value: settingValue(t, i18n.language, first[0], String(first[1])),
              })
            : t('settings.appliedMany', { count: entries.length }),
      });
    }
  }

  const changes = settingsChanges(current, draft, settings.maxWatchdogTimeoutSeconds);
  const changed = changes ? Object.entries(changes) : [];
  const invalid = changes === null;
  const dirty = invalid || changed.length > 0;
  const set = (patch: Partial<SettingsDraft>) => setDraft({ ...draft, ...patch });
  const unitIdInvalid = parseUnitId(draft.unitId) === null;
  const timeout = parseDecimal(draft.watchdogTimeoutSeconds);
  const timeoutInvalid =
    timeout === null || timeout <= 0 || timeout > settings.maxWatchdogTimeoutSeconds;

  const example = transmitters(welcome).find((s) => s.modbus && s.urv !== null);
  const exampleText = (format: string): ReactNode => {
    if (!example || example.urv === null) return undefined;
    const value = `${formatNumber(i18n.language, example.urv * example.unitFactor)} ${example.unit}`;
    const raw = fullScale[format];
    return (
      <Trans
        i18nKey={raw === undefined ? 'settings.formatExampleFloat' : 'settings.formatExample'}
        values={{ signal: example.name, value, raw: raw ?? value }}
        components={{ strong: <strong className="ui-value" /> }}
      />
    );
  };
  const valueText = (setting: string, value: unknown) =>
    settingValue(t, i18n.language, setting, String(value));

  return (
    <form
      className="settings-tab"
      onSubmit={(event) => {
        event.preventDefault();
        if (changes && changed.length > 0) {
          setSent(changes);
          onApply(changes);
        }
      }}
    >
      <p className="settings-tab__intro">{t('settings.hint')}</p>

      <Section
        id="settings-format"
        title={t('settings.format')}
        description={t('settings.formatHint')}
      >
        <ChoiceGroup
          legend={t('settings.format')}
          legendHidden
          name="analog-format"
          value={draft.format}
          disabled={disabled}
          choices={FORMATS.map((f) => ({
            value: f,
            label: translateDynamic(t, `settings.values.format.${f}`, f),
            description: exampleText(f),
            testId: `settings-format-${f}`,
          }))}
          onChange={(format) => set({ format })}
        />
        <Field label={t('settings.wordOrder')} hint={t('settings.wordOrderHint')}>
          <Select
            value={draft.wordOrder}
            disabled={disabled}
            data-testid="settings-word-order"
            onChange={(e) => set({ wordOrder: e.target.value })}
          >
            {ORDERS.map((o) => (
              <option key={o} value={o}>
                {translateDynamic(t, `settings.values.wordOrder.${o}`, o)}
              </option>
            ))}
          </Select>
        </Field>
      </Section>

      <Section
        id="settings-unit"
        title={t('settings.unitId')}
        description={t('settings.unitIdHint')}
      >
        <Field
          label={t('settings.unitIdLabel')}
          hint={t('settings.unitIdRange')}
          error={unitIdInvalid ? t('createPlant.unitIdError') : undefined}
        >
          <Input
            mono
            className="settings-tab__short"
            inputMode="numeric"
            value={draft.unitId}
            disabled={disabled}
            data-testid="settings-unit-id"
            onChange={(e) => set({ unitId: e.target.value })}
          />
        </Field>
      </Section>

      <Section
        id="settings-watchdog"
        title={t('settings.watchdog')}
        description={t('settings.watchdogHint')}
      >
        <Checkbox
          label={t('settings.watchdogEnabled')}
          checked={draft.watchdogEnabled}
          disabled={disabled}
          data-testid="settings-watchdog"
          onChange={(e) => set({ watchdogEnabled: e.target.checked })}
        />
        <Field
          label={t('settings.watchdogTimeout')}
          suffix="s"
          error={
            timeoutInvalid
              ? t('settings.timeoutError', {
                  max: formatNumber(i18n.language, settings.maxWatchdogTimeoutSeconds),
                })
              : undefined
          }
        >
          <Input
            mono
            className="settings-tab__short"
            inputMode="decimal"
            value={draft.watchdogTimeoutSeconds}
            disabled={disabled}
            data-testid="settings-watchdog-timeout"
            onChange={(e) => set({ watchdogTimeoutSeconds: e.target.value })}
          />
        </Field>
      </Section>

      <Section
        id="settings-masters"
        title={t('settings.masterPolicy')}
        description={t('settings.singleHint')}
      >
        <ChoiceGroup
          legend={t('settings.masterPolicy')}
          legendHidden
          name="master-policy"
          value={draft.masterPolicy}
          disabled={disabled}
          choices={POLICIES.map((p) => ({
            value: p,
            label: translateDynamic(t, `settings.values.masterPolicy.${p}`, p),
            testId: `settings-master-policy-${p}`,
          }))}
          onChange={(masterPolicy) => set({ masterPolicy })}
        />
      </Section>

      <Section
        id="settings-diagnostics"
        title={t('settings.diagnosticsHeading')}
        description={
          settings.diagnosticsLocked
            ? t('settings.diagnosticsLocked')
            : t('settings.diagnosticsHint')
        }
      >
        <Checkbox
          label={t('settings.diagnosticsEnabled')}
          checked={draft.diagnosticsEnabled}
          disabled={disabled || settings.diagnosticsLocked}
          data-testid="settings-diagnostics"
          onChange={(e) => set({ diagnosticsEnabled: e.target.checked })}
        />
      </Section>

      <div
        className={dirty ? 'settings-bar settings-bar--dirty' : 'settings-bar'}
        role="region"
        aria-label={t('settings.pendingRegion')}
      >
        <div className="settings-bar__text" aria-live="polite">
          {!dirty && <span className="settings-bar__muted">{t('settings.noPending')}</span>}
          {invalid && <strong>{t('settings.invalidPending')}</strong>}
          {!invalid && changed.length > 0 && (
            <>
              <strong>{t('settings.pending', { count: changed.length })}</strong>
              <ul className="settings-bar__changes">
                {changed.map(([key, value]) => (
                  <li key={key}>
                    {t('settings.pendingChange', {
                      setting: translateDynamic(t, `log.settings.${key}`, key),
                      old: valueText(key, current[key as keyof PlantSettingsInfo]),
                      new: valueText(key, value),
                    })}
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
        <div className="settings-bar__actions">
          <Button disabled={!dirty} onClick={() => setDraft(toDraft(current))}>
            {t('settings.discard')}
          </Button>
          <Button
            type="submit"
            variant="primary"
            disabled={disabled || invalid || changed.length === 0}
            data-testid="settings-apply"
          >
            {t('settings.apply')}
          </Button>
        </div>
      </div>
    </form>
  );
}
