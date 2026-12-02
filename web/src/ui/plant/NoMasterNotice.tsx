import { Copy, Plug } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button, useToast } from '../../design/components';
import { Icon } from '../../design/Icon';
import type {
  ModbusStatusMessage,
  SettingsMessage,
  WelcomeMessage,
} from '../../net/contracts.generated';
import { translateDynamic } from '../format';

export interface NoMasterNoticeProps {
  welcome: WelcomeMessage;
  modbus: ModbusStatusMessage | null;
  settings: SettingsMessage | null;
  onOpenConnection: () => void;
}

/**
 * Sem mestre conectado (E01): a planta roda, mas nada a controla. Mostra o que configurar no mestre (servidor,
 * porta, Unit ID e formato), com copiar, e leva à aba Conexão.
 */
export function NoMasterNotice({
  welcome,
  modbus,
  settings,
  onOpenConnection,
}: NoMasterNoticeProps) {
  const { t } = useTranslation();
  const toast = useToast();
  const server = welcome.serverAddress ?? window.location.hostname;
  const port = modbus?.port ?? welcome.plant.modbusPort;
  const format = settings?.settings.format;

  function copy(text: string, done: string) {
    void navigator.clipboard?.writeText(text).then(
      () => toast.show(done),
      () => undefined,
    );
  }

  return (
    <section className="no-master" aria-labelledby="no-master-title" data-testid="no-master">
      <div className="no-master__heading">
        <Icon icon={Plug} />
        <h2 id="no-master-title" className="no-master__title">
          {t('hmi.noMaster.title')}
        </h2>
        <span className="no-master__text">{t('hmi.noMaster.text')}</span>
      </div>
      <dl className="no-master__facts">
        <div className="no-master__fact">
          <dt className="ui-section-label">{t('modbus.server')}</dt>
          <dd>
            <span className="no-master__value" data-testid="modbus-server">
              {server}
            </span>
            <Button size="sm" icon={Copy} onClick={() => copy(server, t('hmi.copiedAddress'))}>
              {t('common.copy')}
            </Button>
          </dd>
        </div>
        <div className="no-master__fact">
          <dt className="ui-section-label">{t('modbus.port')}</dt>
          <dd>
            <span className="no-master__value" data-testid="modbus-port">
              {port}
            </span>
            <Button size="sm" icon={Copy} onClick={() => copy(String(port), t('hmi.copiedPort'))}>
              {t('common.copy')}
            </Button>
          </dd>
        </div>
        <div className="no-master__fact">
          <dt className="ui-section-label">{t('modbus.unitId')}</dt>
          <dd>
            <span className="no-master__value" data-testid="modbus-unit-id">
              {modbus?.unitId ?? ''}
            </span>
          </dd>
        </div>
        {format && (
          <div className="no-master__fact">
            <dt className="ui-section-label">{t('settings.format')}</dt>
            <dd className="no-master__format">
              {translateDynamic(t, `settings.values.format.${format}`, format)}
            </dd>
          </div>
        )}
      </dl>
      <div className="no-master__actions">
        <Button variant="primary" icon={Plug} onClick={onOpenConnection}>
          {t('hmi.noMaster.openConnection')}
        </Button>
        <span className="no-master__hint">{t('hmi.noMaster.guidesHint')}</span>
      </div>
    </section>
  );
}
