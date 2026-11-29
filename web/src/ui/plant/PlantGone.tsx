import { RotateCcw } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button } from '../../design/components';
import type { IncompatibleMessage } from '../../net/contracts.generated';
import { SocketErrorCodes } from '../../net/contracts.generated';
import type { ConnectionStatus } from '../../net/plantSocket';
import { AppLink } from '../AppLink';
import { socketErrorText } from '../format';
import { scenariosPath } from '../links';

export interface PlantGoneProps {
  status: ConnectionStatus;
  errorCode: string | null;
  incompatible: IncompatibleMessage | null;
}

/**
 * A planta não pode ser mostrada (E06): o site foi atualizado (outra versão do protocolo) ou a planta não
 * existe mais. Em vez dos painéis, a ação certa: recarregar a página ou abrir outra planta.
 */
export function PlantGone({ status, errorCode, incompatible }: PlantGoneProps) {
  const { t } = useTranslation();
  const ended =
    errorCode === SocketErrorCodes.plantNotFound || errorCode === SocketErrorCodes.plantEnded;

  const title =
    status === 'incompatible'
      ? t('notices.updatedTitle')
      : ended
        ? t('notices.endedTitle')
        : t('notices.failedTitle');

  return (
    <div className="plant-gone">
      <section className="plant-gone__card" role="alert" aria-labelledby="plant-gone-title">
        <h2 id="plant-gone-title" className="plant-gone__title">
          {title}
        </h2>
        {incompatible ? (
          <p data-testid="incompatible">
            {t('connection.incompatible', {
              client: incompatible.clientProtocolVersion,
              server: incompatible.serverProtocolVersion,
            })}
          </p>
        ) : ended ? (
          <p data-testid="socket-error">{t('notices.endedText')}</p>
        ) : (
          <p data-testid="socket-error">
            {errorCode ? socketErrorText(t, errorCode) : t('connection.status.failed')}
          </p>
        )}
        <div className="plant-gone__actions">
          {status === 'incompatible' || !ended ? (
            <Button variant="primary" icon={RotateCcw} onClick={() => window.location.reload()}>
              {t('notices.reload')}
            </Button>
          ) : null}
          <AppLink
            to={scenariosPath}
            className={ended ? 'ui-button ui-button--primary' : 'ui-button ui-button--secondary'}
          >
            {t('connection.backHome')}
          </AppLink>
        </div>
      </section>
    </div>
  );
}
