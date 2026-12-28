import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, Field, Input, Notice } from '../../design/components';
import { confirmEmail, resetPassword } from '../../net/account';
import { AppLink } from '../AppLink';
import { apiErrorText } from '../format';
import { loginPath } from '../links';
import { minPasswordLength } from './LoginPage';
import { useAction, type Action } from './useAction';

interface EmailLink {
  accountId: string;
  code: string;
}

/** Conta e código do link do e-mail. Vêm no fragmento, que o navegador não manda ao servidor nem a outros sites. */
export function readEmailLink(hash: string): EmailLink | null {
  const values = new URLSearchParams(hash.replace(/^#/, ''));
  const accountId = values.get('id');
  const code = values.get('code');
  return accountId && code ? { accountId, code } : null;
}

function useEmailLink(): EmailLink | null {
  const [link] = useState(() => readEmailLink(window.location.hash));
  useEffect(() => {
    // O código não fica na barra de endereço nem no histórico.
    window.history.replaceState(null, '', window.location.pathname);
  }, []);
  return link;
}

function EmailLinkCard({
  title,
  link,
  done,
  action,
  children,
}: {
  title: string;
  link: EmailLink | null;
  /** Texto de sucesso; nulo enquanto não terminou. */
  done: string | null;
  action: Action;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  return (
    <div className="auth">
      <section className="auth__card" aria-labelledby="auth-title">
        <h1 id="auth-title" className="auth__title">
          {title}
        </h1>
        {action.error && <Notice live="alert">{apiErrorText(t, action.error)}</Notice>}
        {link === null && <Notice live="alert">{t('auth.brokenLink')}</Notice>}
        {done ? <p role="status">{done}</p> : link && children}
        {(done || !link || action.error) && (
          <AppLink
            to={loginPath}
            className={done ? 'ui-button ui-button--primary auth__wide' : 'ui-button auth__wide'}
          >
            {t('auth.signIn')}
          </AppLink>
        )}
      </section>
    </div>
  );
}

/**
 * Link do e-mail de cadastro. Pede um clique, em vez de confirmar ao abrir: verificadores de e-mail abrem os links
 * antes da pessoa.
 */
export function ConfirmEmailPage() {
  const { t } = useTranslation();
  const link = useEmailLink();
  const action = useAction();
  const [done, setDone] = useState(false);
  return (
    <EmailLinkCard
      title={t('auth.confirmTitle')}
      link={link}
      done={done ? t('auth.confirmed') : null}
      action={action}
    >
      <p>{t('auth.confirmText')}</p>
      <Button
        variant="primary"
        disabled={action.busy}
        onClick={() => {
          if (link) void action.run(() => confirmEmail(link)).then(setDone);
        }}
      >
        {t('auth.confirm')}
      </Button>
    </EmailLinkCard>
  );
}

/** Link do e-mail de recuperação: escolher outra senha. */
export function ResetPasswordPage() {
  const { t } = useTranslation();
  const link = useEmailLink();
  const action = useAction();
  const [password, setPassword] = useState('');
  const [done, setDone] = useState(false);

  function submit(event: FormEvent) {
    event.preventDefault();
    if (link) {
      void action.run(() => resetPassword({ ...link, newPassword: password })).then(setDone);
    }
  }

  return (
    <EmailLinkCard
      title={t('auth.resetTitle')}
      link={link}
      done={done ? t('auth.resetDone') : null}
      action={action}
    >
      <form className="auth__form" onSubmit={submit}>
        <Field
          label={t('auth.newPassword')}
          hint={t('auth.passwordHint', { count: minPasswordLength })}
        >
          <Input
            required
            type="password"
            minLength={minPasswordLength}
            autoComplete="new-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
        </Field>
        <Button type="submit" variant="primary" disabled={action.busy}>
          {t('auth.resetSave')}
        </Button>
      </form>
    </EmailLinkCard>
  );
}
