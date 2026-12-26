import { Clock, X } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, Notice } from '../../design/components';
import { AccountsStatuses } from '../../net/contracts.generated';
import { useSession } from '../../net/session';
import { AppLink } from '../AppLink';
import { loginPath } from '../links';
import { useNow } from './useNow';

/** O aviso aparece quando faltam 10 minutos (E08). */
export const visitorWarningMs = 10 * 60_000;

/** Tempo que resta à planta de visitante, na barra de estado (E08). */
export function VisitorTimeLeft({ expiresAt }: { expiresAt: number }) {
  const { t } = useTranslation();
  const minutes = Math.floor((expiresAt - useNow()) / 60_000);
  return (
    <span className="plant-status__fact" data-testid="visitor-time" data-minutes={minutes}>
      {minutes >= 1
        ? t('plantBar.visitorTimeLeft', { count: minutes })
        : t('plantBar.visitorLastMinute')}
    </span>
  );
}

/** Aviso de que a planta de visitante está perto do fim (E08); fechado, não volta. */
export function VisitorNotice({ expiresAt }: { expiresAt: number }) {
  const { t } = useTranslation();
  const session = useSession();
  const [dismissed, setDismissed] = useState(false);
  const now = useNow();
  if (dismissed || expiresAt - now > visitorWarningMs) return null;
  return (
    <Notice
      icon={Clock}
      title={t('notices.visitorEnding')}
      data-testid="visitor-ending"
      actions={
        <>
          {session?.accounts === AccountsStatuses.enabled && !session.account && (
            <AppLink to={loginPath} className="ui-button ui-button--sm">
              {t('plantBar.signIn')}
            </AppLink>
          )}
          <Button size="sm" variant="ghost" icon={X} iconOnly onClick={() => setDismissed(true)}>
            {t('notices.dismiss')}
          </Button>
        </>
      }
    >
      {t('notices.visitorEndingText')}
    </Notice>
  );
}
