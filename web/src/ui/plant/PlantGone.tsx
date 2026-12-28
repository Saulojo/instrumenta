import { RotateCcw } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button, Notice } from '../../design/components';
import { openPlant } from '../../net/api';
import type { IncompatibleMessage } from '../../net/contracts.generated';
import { AccountsStatuses, SocketErrorCodes } from '../../net/contracts.generated';
import type { ConnectionStatus } from '../../net/plantSocket';
import { useSession } from '../../net/session';
import { useAction } from '../account/useAction';
import { AppLink } from '../AppLink';
import { apiErrorText, socketErrorText } from '../format';
import { classPath, loginLink, plantsPath, scenariosPath } from '../links';
import { plantPath } from '../navigation';

export interface PlantGoneProps {
  plantId: string;
  status: ConnectionStatus;
  errorCode: string | null;
  incompatible: IncompatibleMessage | null;
  /** A planta é salva: encerrada, ela está hibernando, e recarregar a página a retoma. */
  saved: boolean;
  /** Quem via a planta só observava (D91): ela não é retomada por ele. */
  observer?: boolean | undefined;
  /** Turma da planta, se é de uma atividade. */
  classId?: string | undefined;
}

/**
 * A planta não pode ser mostrada (E06). Em vez dos painéis, o motivo e a ação certa: recarregar a página, retomar
 * a planta salva, recomeçar do início, entrar na conta ou abrir outra planta.
 */
export function PlantGone({
  plantId,
  status,
  errorCode,
  incompatible,
  saved,
  observer = false,
  classId,
}: PlantGoneProps) {
  const { t } = useTranslation();
  const session = useSession();
  const restart = useAction();

  const updated = status === 'incompatible';
  const asleep =
    errorCode === SocketErrorCodes.plantAsleep ||
    (observer && errorCode === SocketErrorCodes.plantEnded);
  const activity =
    errorCode === SocketErrorCodes.activityClosed ||
    errorCode === SocketErrorCodes.activityScheduled;
  const hibernated = errorCode === SocketErrorCodes.plantEnded && saved && !observer;
  const timeOver = errorCode === SocketErrorCodes.visitorTimeOver;
  const mismatch = errorCode === SocketErrorCodes.plantStateMismatch;
  const ended =
    !hibernated &&
    !asleep &&
    (errorCode === SocketErrorCodes.plantNotFound || errorCode === SocketErrorCodes.plantEnded);
  // Sem conta, a planta de uma conta "não existe": oferece entrar e voltar para cá.
  const signIn =
    (ended || timeOver) && session?.accounts === AccountsStatuses.enabled && !session.account;
  const removed = errorCode === SocketErrorCodes.accessRemoved;
  const final = ended || timeOver || removed || asleep || activity;

  const title = updated
    ? t('notices.updatedTitle')
    : asleep
      ? t('notices.asleepTitle')
      : activity
        ? t('notices.activityTitle')
        : hibernated
          ? t('notices.hibernatedTitle')
          : timeOver
            ? t('notices.timeOverTitle')
            : ended
              ? t('notices.endedTitle')
              : removed
                ? t('notices.removedTitle')
                : t('notices.failedTitle');

  const text = asleep
    ? socketErrorText(t, SocketErrorCodes.plantAsleep)
    : hibernated
      ? t('notices.hibernatedText')
      : timeOver
        ? t('notices.timeOverText')
        : ended
          ? t('notices.endedText')
          : removed
            ? t('notices.removedText')
            : errorCode
              ? socketErrorText(t, errorCode)
              : t('connection.status.failed');

  async function startOver() {
    if (await restart.run(async () => void (await openPlant(plantId, true)))) {
      window.location.reload();
    }
  }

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
        ) : (
          <p data-testid="socket-error">{text}</p>
        )}
        {signIn && ended && <p>{t('notices.signInText')}</p>}
        {mismatch && <p>{t('notices.mismatchText')}</p>}
        {restart.error && <Notice live="alert">{apiErrorText(t, restart.error)}</Notice>}
        <div className="plant-gone__actions">
          {mismatch ? (
            <Button variant="primary" disabled={restart.busy} onClick={() => void startOver()}>
              {t('notices.restartFromStart')}
            </Button>
          ) : (
            !final && (
              <Button variant="primary" icon={RotateCcw} onClick={() => window.location.reload()}>
                {hibernated ? t('notices.resume') : t('notices.reload')}
              </Button>
            )
          )}
          <AppLink
            to={classId ? classPath(classId) : session?.account ? plantsPath : scenariosPath}
            className={final ? 'ui-button ui-button--primary' : 'ui-button ui-button--secondary'}
          >
            {classId
              ? t('classes.backToClass')
              : session?.account
                ? t('nav.myPlants')
                : t('connection.backHome')}
          </AppLink>
          {signIn && (
            <AppLink
              to={loginLink(ended ? plantPath(plantId) : undefined)}
              className="ui-button ui-button--secondary"
            >
              {t('plantBar.signIn')}
            </AppLink>
          )}
        </div>
      </section>
    </div>
  );
}
