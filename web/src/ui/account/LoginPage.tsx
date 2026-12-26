import { useEffect, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, Checkbox, Field, Input, Notice, SegmentedControl } from '../../design/components';
import {
  externalUrl,
  forgotPassword,
  login,
  register,
  resendConfirmation,
} from '../../net/account';
import { AccountsStatuses, ApiErrorCodes } from '../../net/contracts.generated';
import { refreshSession, useSession } from '../../net/session';
import { AppLink } from '../AppLink';
import { apiErrorText, translateDynamic } from '../format';
import { plantsPath, scenariosPath } from '../links';
import { navigate } from '../navigation';
import { useAction } from './useAction';

/** Tamanho mínimo da senha, o mesmo do servidor (AccountsServices.MinPasswordLength). */
export const minPasswordLength = 10;

type Mode = 'signIn' | 'signUp' | 'forgot';
/** E-mail enviado: qual, e para quem. */
type Sent = { kind: 'signUpSent' | 'confirmSent' | 'resetSent'; email: string };

/** Para onde ir depois de entrar (`?return=`): só caminhos deste site. */
export function returnPath(search: string): string {
  const path = new URLSearchParams(search).get('return');
  return path && /^\/(?![/\\])/.test(path) ? path : plantsPath;
}

/** Entrar e criar conta (T13): login social, e-mail e senha, recuperação da senha ou seguir como visitante. */
export function LoginPage() {
  const { t } = useTranslation();
  const session = useSession();
  const [query] = useState(() => window.location.search);
  const returnTo = returnPath(query);
  const [mode, setMode] = useState<Mode>('signIn');
  const [sent, setSent] = useState<Sent | null>(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [remember, setRemember] = useState(false);
  // O login social volta para cá com o erro na URL.
  const action = useAction(new URLSearchParams(query).get('error'));
  const signedIn = Boolean(session?.account);

  useEffect(() => {
    if (signedIn) navigate(returnTo, { replace: true });
  }, [signedIn, returnTo]);

  function change(next: Mode) {
    setMode(next);
    setPassword('');
    action.clear();
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (mode === 'signIn') {
      await action.run(async () => {
        await login({ email, password, remember });
        await refreshSession();
      });
    } else if (mode === 'signUp') {
      if (await action.run(() => register({ email, displayName, password }))) {
        setSent({ kind: 'signUpSent', email });
      }
    } else if (await action.run(() => forgotPassword({ email }))) {
      setSent({ kind: 'resetSent', email });
    }
  }

  async function resend(address: string, again: Sent['kind']) {
    const send = again === 'resetSent' ? forgotPassword : resendConfirmation;
    if (await action.run(() => send({ email: address }))) {
      setSent({ kind: again === 'resetSent' ? again : 'confirmSent', email: address });
    }
  }

  const error = action.error && (
    <Notice live="alert" data-testid="auth-error">
      <p>{apiErrorText(t, action.error)}</p>
      {action.error === ApiErrorCodes.emailNotConfirmed && email && (
        <Button size="sm" disabled={action.busy} onClick={() => void resend(email, 'confirmSent')}>
          {t('auth.resend')}
        </Button>
      )}
    </Notice>
  );

  if (sent) {
    return (
      <div className="auth">
        <section className="auth__card" aria-labelledby="auth-title">
          <h1 id="auth-title" className="auth__title">
            {t('auth.checkMailTitle')}
          </h1>
          <p role="status" data-testid="mail-sent">
            {t(`auth.${sent.kind}`, { email: sent.email })}
          </p>
          <p className="auth__note">{t('auth.mailHint')}</p>
          {error}
          <div className="auth__row">
            <Button disabled={action.busy} onClick={() => void resend(sent.email, sent.kind)}>
              {t('auth.resend')}
            </Button>
            <Button
              variant="primary"
              onClick={() => {
                setSent(null);
                change('signIn');
              }}
            >
              {t('auth.signIn')}
            </Button>
          </div>
        </section>
      </div>
    );
  }

  const enabled = session?.accounts === AccountsStatuses.enabled;
  const forgot = mode === 'forgot';
  return (
    <div className="auth">
      <section className="auth__card" aria-labelledby="auth-title">
        <h1 id="auth-title" className="auth__title">
          {forgot ? t('auth.forgotTitle') : t('auth.title')}
        </h1>
        <p className="auth__note">{forgot ? t('auth.forgotText') : t('auth.intro')}</p>
        {!session && <p role="status">{t('common.loading')}</p>}
        {session && !enabled && (
          <Notice live="alert">
            {session.accounts === AccountsStatuses.disabled
              ? t('auth.disabled')
              : apiErrorText(t, ApiErrorCodes.accountsUnavailable)}
          </Notice>
        )}
        {error}
        {enabled && (
          <>
            {!forgot && (
              <SegmentedControl
                label={t('auth.title')}
                value={mode}
                onChange={change}
                options={[
                  { value: 'signIn', label: t('auth.signIn'), testId: 'auth-sign-in' },
                  { value: 'signUp', label: t('auth.signUp'), testId: 'auth-sign-up' },
                ]}
              />
            )}
            {!forgot && session.providers.length > 0 && (
              <>
                <div className="auth__providers">
                  {session.providers.map((provider) => (
                    <form key={provider} method="post" action={externalUrl(provider, returnTo)}>
                      <Button type="submit" className="auth__wide">
                        {t('auth.continueWith', {
                          provider: translateDynamic(t, `auth.providers.${provider}`, provider),
                        })}
                      </Button>
                    </form>
                  ))}
                </div>
                <p className="auth__divider">{t('auth.orEmail')}</p>
              </>
            )}
            {mode !== 'signIn' && !session.emailEnabled ? (
              <Notice live="none">{apiErrorText(t, ApiErrorCodes.emailUnavailable)}</Notice>
            ) : (
              <form className="auth__form" onSubmit={(event) => void submit(event)}>
                {mode === 'signUp' && (
                  <Field label={t('auth.displayName')} hint={t('auth.displayNameHint')}>
                    <Input
                      required
                      maxLength={60}
                      autoComplete="name"
                      value={displayName}
                      onChange={(event) => setDisplayName(event.target.value)}
                    />
                  </Field>
                )}
                <Field label={t('auth.email')}>
                  <Input
                    required
                    type="email"
                    autoComplete="email"
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                  />
                </Field>
                {!forgot && (
                  <Field
                    label={t('auth.password')}
                    hint={
                      mode === 'signUp'
                        ? t('auth.passwordHint', { count: minPasswordLength })
                        : undefined
                    }
                  >
                    <Input
                      required
                      type="password"
                      minLength={mode === 'signUp' ? minPasswordLength : undefined}
                      autoComplete={mode === 'signUp' ? 'new-password' : 'current-password'}
                      value={password}
                      onChange={(event) => setPassword(event.target.value)}
                    />
                  </Field>
                )}
                {mode === 'signIn' && (
                  <div>
                    <Checkbox
                      label={t('auth.remember')}
                      checked={remember}
                      aria-describedby="remember-hint"
                      onChange={(event) => setRemember(event.target.checked)}
                    />
                    <p id="remember-hint" className="ui-field__hint">
                      {t('auth.rememberHint')}
                    </p>
                  </div>
                )}
                <Button
                  type="submit"
                  variant="primary"
                  className="auth__wide"
                  disabled={action.busy}
                  data-testid="auth-submit"
                >
                  {forgot ? t('auth.sendLink') : t(`auth.${mode}`)}
                </Button>
              </form>
            )}
            {mode === 'signIn' && session.emailEnabled && (
              <Button variant="ghost" onClick={() => change('forgot')}>
                {t('auth.forgotPassword')}
              </Button>
            )}
            {forgot && (
              <Button variant="ghost" onClick={() => change('signIn')}>
                {t('auth.back')}
              </Button>
            )}
            {mode === 'signUp' && <p className="auth__note">{t('auth.privacy')}</p>}
          </>
        )}
      </section>
      {!forgot && (
        <p className="auth__visitor">
          <AppLink to={scenariosPath}>{t('auth.continueAsVisitor')}</AppLink>
          <span>{t('auth.visitorHint')}</span>
        </p>
      )}
    </div>
  );
}
