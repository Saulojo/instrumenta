import { Copy, ExternalLink } from 'lucide-react';
import { useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import {
  Button,
  ConfirmDialog,
  Panel,
  SegmentedControl,
  Table,
  useToast,
} from '../../design/components';
import { Icon } from '../../design/Icon';
import type {
  ModbusStatusMessage,
  SettingsMessage,
  WelcomeMessage,
} from '../../net/contracts.generated';
import { translateDynamic } from '../format';
import { guidesUrl } from '../links';
import { ioMapPath } from '../navigation';

/** Guias de conexão por mestre: textos em `connection.guides`, guia completo em `docs/guias`. */
export const masterGuides = [
  { id: 'codesys', file: 'codesys.md', steps: 4 },
  { id: 'openplc', file: 'openplc.md', steps: 4 },
  { id: 'tia', file: 'tia-portal.md', steps: 4 },
  { id: 'python', file: 'python.md', steps: 3 },
] as const;
type GuideId = (typeof masterGuides)[number]['id'];

/** Copia um texto e avisa; sem área de transferência (página sem HTTPS), não faz nada. */
export function useCopy(): (text: string, done: string) => void {
  const toast = useToast();
  return (text, done) => {
    void navigator.clipboard?.writeText(text).then(
      () => toast.show(done),
      () => undefined,
    );
  };
}

export interface ConnectionTabProps {
  welcome: WelcomeMessage;
  modbus: ModbusStatusMessage | null;
  settings: SettingsMessage | null;
  disabled: boolean;
  onRevoke: (address: string) => void;
  onOpenSettings: () => void;
  onOpenLog: () => void;
}

/**
 * Conexão do mestre (T05, nível 4 da ISA-101): o que configurar no mestre, como conectar (guias por mestre),
 * os mestres autorizados e as conexões abertas, e o que fazer quando não conecta.
 */
export function ConnectionTab({
  welcome,
  modbus,
  settings,
  disabled,
  onRevoke,
  onOpenSettings,
  onOpenLog,
}: ConnectionTabProps) {
  const { t, i18n } = useTranslation();
  const copy = useCopy();
  const [guide, setGuide] = useState<GuideId>('codesys');
  const [revoking, setRevoking] = useState<string | null>(null);
  const server = welcome.serverAddress ?? window.location.hostname;
  const port = modbus?.port ?? welcome.plant.modbusPort;
  const unitId = modbus?.unitId ?? settings?.settings.unitId ?? 1;
  const format = settings?.settings.format;
  const policy = settings?.settings.masterPolicy ?? 'multiple';
  const authorized = modbus?.authorizedMasters ?? [];
  const connections = modbus?.connections ?? [];
  const chosen = masterGuides.find((g) => g.id === guide) ?? masterGuides[0];
  const number = new Intl.NumberFormat(i18n.language, { maximumFractionDigits: 1 });
  const time = new Intl.DateTimeFormat(i18n.language, { timeStyle: 'medium' });
  const guideName = t(`connection.guides.${chosen.id}.name`);

  return (
    <div className="connection">
      <div className="connection__main">
        <Panel title={t('connection.dataHeading')} headingLevel={2}>
          <dl className="connection__facts">
            <div className="connection__fact">
              <dt className="ui-section-label">{t('modbus.server')}</dt>
              <dd className="connection__value" data-testid="modbus-server">
                {server}
              </dd>
              <dd>
                <Button size="sm" icon={Copy} onClick={() => copy(server, t('hmi.copiedAddress'))}>
                  {t('common.copy')}
                </Button>
              </dd>
            </div>
            <div className="connection__fact">
              <dt className="ui-section-label">{t('modbus.port')}</dt>
              <dd className="connection__value" data-testid="modbus-port">
                {port}
              </dd>
              <dd>
                <Button
                  size="sm"
                  icon={Copy}
                  onClick={() => copy(String(port), t('hmi.copiedPort'))}
                >
                  {t('common.copy')}
                </Button>
              </dd>
            </div>
            <div className="connection__fact">
              <dt className="ui-section-label">{t('modbus.unitId')}</dt>
              <dd className="connection__value" data-testid="modbus-unit-id">
                {unitId}
              </dd>
              <dd>
                <button type="button" className="connection__link" onClick={onOpenSettings}>
                  {t('connection.changeInSettings')}
                </button>
              </dd>
            </div>
            {format && (
              <div className="connection__fact">
                <dt className="ui-section-label">{t('settings.format')}</dt>
                <dd className="connection__format">
                  {translateDynamic(t, `settings.values.format.${format}`, format)}
                </dd>
                <dd>
                  <button type="button" className="connection__link" onClick={onOpenSettings}>
                    {t('connection.changeInSettings')}
                  </button>
                </dd>
              </div>
            )}
          </dl>
          <p className="ui-field__hint">
            {t('connection.addressingHint')}{' '}
            <a
              href={ioMapPath(welcome.plant.id)}
              target="_blank"
              rel="noopener"
              className="connection__link"
            >
              {t('connection.viewIoMap')}
              <span className="ui-visually-hidden"> ({t('common.opensNewTab')})</span>
            </a>
          </p>
        </Panel>

        <Panel title={t('connection.howToConnect')} headingLevel={2}>
          <div className="connection__guide">
            <SegmentedControl
              label={t('connection.chooseMaster')}
              value={guide}
              options={masterGuides.map((g) => ({
                value: g.id,
                label: t(`connection.guides.${g.id}.name`),
                testId: `guide-${g.id}`,
              }))}
              onChange={setGuide}
            />
            <ol className="connection__steps" data-testid="guide-steps">
              {Array.from({ length: chosen.steps }, (_, i) => (
                <li key={i}>
                  {translateDynamic(t, `connection.guides.${chosen.id}.step${i + 1}`, '', {
                    address: server,
                    port,
                    unitId,
                  })}
                </li>
              ))}
            </ol>
            <a
              href={`${guidesUrl}/${chosen.file}`}
              target="_blank"
              rel="noopener"
              className="connection__link connection__external"
            >
              {t('connection.guideLink', { name: guideName })}
              <Icon icon={ExternalLink} size={16} />
              <span className="ui-visually-hidden"> ({t('common.opensNewTab')})</span>
            </a>
          </div>
        </Panel>
      </div>

      <div className="connection__side">
        <Panel title={t('connection.authorizedHeading')} headingLevel={2}>
          <p className="ui-field__hint">
            <Trans
              i18nKey="connection.masterMode"
              values={{
                mode: translateDynamic(t, `settings.values.masterPolicy.${policy}`, policy),
              }}
              components={{
                link: (
                  <button type="button" className="connection__link" onClick={onOpenSettings} />
                ),
              }}
            />
          </p>
          {authorized.length === 0 ? (
            <p className="connection__empty">{t('masters.none')}</p>
          ) : (
            <Table caption={t('connection.authorizedHeading')} captionHidden>
              <thead>
                <tr>
                  <th scope="col">{t('connection.columns.ip')}</th>
                  <th scope="col">
                    <span className="ui-visually-hidden">{t('common.actions')}</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {authorized.map((address) => (
                  <tr key={address} data-testid={`master-${address}`}>
                    <td className="ui-table__mono">{address}</td>
                    <td className="ui-table__num">
                      <Button size="sm" disabled={disabled} onClick={() => setRevoking(address)}>
                        {t('masters.revoke')}
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </Table>
          )}
        </Panel>

        {connections.length === 0 ? (
          <Panel title={t('connection.waitingTitle')} headingLevel={2}>
            <p className="connection__empty">{t('connection.waitingText')}</p>
          </Panel>
        ) : (
          <Panel title={t('masters.connections')} headingLevel={2}>
            <Table caption={t('masters.connections')} captionHidden>
              <thead>
                <tr>
                  <th scope="col">{t('connection.columns.origin')}</th>
                  <th scope="col">{t('connection.columns.since')}</th>
                  <th scope="col">{t('connection.columns.state')}</th>
                </tr>
              </thead>
              <tbody>
                {connections.map((c) => (
                  <tr key={c.id}>
                    <td className="ui-table__mono">
                      {c.address}:{c.port}
                    </td>
                    <td className="ui-table__mono">{time.format(new Date(c.connectedUtc))}</td>
                    <td>{c.authorized ? t('connection.authorized') : t('masters.pending')}</td>
                  </tr>
                ))}
              </tbody>
            </Table>
          </Panel>
        )}

        <Panel title={t('connection.trafficHeading')} headingLevel={2}>
          <dl className="connection__traffic">
            <dt>{t('masters.requestsPerSecond')}</dt>
            <dd
              className="ui-value"
              data-testid="modbus-rate"
              data-value={modbus?.requestsPerSecond ?? 0}
            >
              {number.format(modbus?.requestsPerSecond ?? 0)}
            </dd>
            <dt>{t('masters.requests')}</dt>
            <dd className="ui-value">{number.format(modbus?.requests ?? 0)}</dd>
            <dt>{t('masters.exceptions')}</dt>
            <dd className="ui-value">{number.format(modbus?.exceptionResponses ?? 0)}</dd>
          </dl>
        </Panel>

        <Panel title={t('connection.troubleshootTitle')} headingLevel={2}>
          <p className="connection__help">
            <Trans
              i18nKey="connection.troubleshootText"
              values={{ port }}
              components={{
                link: <button type="button" className="connection__link" onClick={onOpenLog} />,
              }}
            />
          </p>
        </Panel>
      </div>

      <ConfirmDialog
        open={revoking !== null}
        title={t('connection.revokeTitle')}
        confirmLabel={t('connection.revokeYes')}
        onConfirm={() => {
          if (revoking) onRevoke(revoking);
          setRevoking(null);
        }}
        onCancel={() => setRevoking(null)}
      >
        <p>{t('masters.revokeConfirm', { address: revoking ?? '' })}</p>
      </ConfirmDialog>
    </div>
  );
}
