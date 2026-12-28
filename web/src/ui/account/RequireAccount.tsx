import { useEffect, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Notice } from '../../design/components';
import {
  AccountsStatuses,
  ApiErrorCodes,
  type AccountSummary,
  type SessionResponse,
} from '../../net/contracts.generated';
import { useSession } from '../../net/session';
import { apiErrorText } from '../format';
import { loginLink } from '../links';
import { navigate } from '../navigation';

/** Página só para quem tem conta: sem sessão, leva a Entrar e volta para cá depois. */
export function RequireAccount({
  path,
  children,
}: {
  path: string;
  children: (account: AccountSummary, session: SessionResponse) => ReactNode;
}) {
  const { t } = useTranslation();
  const session = useSession();
  const signedOut = session?.accounts === AccountsStatuses.enabled && !session.account;

  useEffect(() => {
    if (signedOut) navigate(loginLink(path), { replace: true });
  }, [signedOut, path]);

  if (session?.account) return children(session.account, session);
  return (
    <div className="page">
      {session && !signedOut ? (
        <Notice live="alert">
          {session.accounts === AccountsStatuses.disabled
            ? t('auth.disabled')
            : apiErrorText(t, ApiErrorCodes.accountsUnavailable)}
        </Notice>
      ) : (
        <p role="status">{t('common.loading')}</p>
      )}
    </div>
  );
}
