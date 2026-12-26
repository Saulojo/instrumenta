import { Download } from 'lucide-react';
import { useEffect, useId, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, ButtonLink, Dialog, Field, Input, Notice, Panel } from '../../design/components';
import {
  changePassword,
  deleteAccount,
  exportUrl,
  externalUrl,
  fetchAccount,
  unlinkProvider,
  updateAccount,
} from '../../net/account';
import type { AccountDetails, SessionResponse } from '../../net/contracts.generated';
import { errorCode } from '../../net/request';
import { refreshSession } from '../../net/session';
import { apiErrorText, translateDynamic } from '../format';
import { accountPath } from '../links';
import { navigate } from '../navigation';
import { minPasswordLength } from './LoginPage';
import { RequireAccount } from './RequireAccount';
import { useAction, type Action } from './useAction';

/** Página da conta: perfil, senha, serviços ligados, baixar os dados e excluir a conta (RNF10). */
export function AccountPage() {
  return (
    <RequireAccount path={accountPath}>
      {(_, session) => <Account session={session} />}
    </RequireAccount>
  );
}

function Account({ session }: { session: SessionResponse }) {
  const { t } = useTranslation();
  const [details, setDetails] = useState<AccountDetails | null>(null);
  // Ligar um serviço volta para cá com o erro na URL.
  const [error, setError] = useState(() =>
    new URLSearchParams(window.location.search).get('error'),
  );

  useEffect(() => {
    const controller = new AbortController();
    fetchAccount(controller.signal).then(setDetails, (reason: unknown) => {
      if (!controller.signal.aborted) setError(errorCode(reason));
    });
    return () => controller.abort();
  }, []);

  return (
    <div className="page account">
      <header className="page__header">
        <h1 className="page__title">{t('account.heading')}</h1>
      </header>
      {error && <Notice live="alert">{apiErrorText(t, error)}</Notice>}
      {!details && !error && <p role="status">{t('common.loading')}</p>}
      {details && (
        <>
          <Profile details={details} onChange={setDetails} />
          <Password
            details={details}
            onChanged={() => setDetails({ ...details, hasPassword: true })}
          />
          <Logins details={details} providers={session.providers} onChange={setDetails} />
          <Panel title={t('account.data')} headingLevel={2}>
            <p>{t('account.exportText')}</p>
            <ButtonLink icon={Download} href={exportUrl} download data-testid="export-account">
              {t('account.export')}
            </ButtonLink>
          </Panel>
          <DeleteAccount details={details} />
        </>
      )}
    </div>
  );
}

function ActionError({ action }: { action: Action }) {
  const { t } = useTranslation();
  return action.error && <Notice live="alert">{apiErrorText(t, action.error)}</Notice>;
}

function Profile({
  details,
  onChange,
}: {
  details: AccountDetails;
  onChange: (details: AccountDetails) => void;
}) {
  const { t, i18n } = useTranslation();
  const [name, setName] = useState(details.displayName);
  const [saved, setSaved] = useState(false);
  const action = useAction();

  async function submit(event: FormEvent) {
    event.preventDefault();
    const ok = await action.run(async () => {
      const updated = await updateAccount({ displayName: name });
      onChange(updated);
      setName(updated.displayName);
      await refreshSession(); // o nome aparece na barra
    });
    setSaved(ok);
  }

  return (
    <Panel title={t('account.profile')} headingLevel={2}>
      <dl className="account__facts">
        <dt>{t('account.email')}</dt>
        <dd>{details.email}</dd>
      </dl>
      <form className="auth__form" onSubmit={(event) => void submit(event)}>
        <Field label={t('auth.displayName')} hint={t('auth.displayNameHint')}>
          <Input
            required
            maxLength={60}
            autoComplete="name"
            value={name}
            onChange={(event) => {
              setName(event.target.value);
              setSaved(false);
            }}
          />
        </Field>
        <ActionError action={action} />
        <div className="auth__row">
          <Button type="submit" disabled={action.busy || name.trim() === details.displayName}>
            {t('common.save')}
          </Button>
          <span role="status">{saved && t('account.saved')}</span>
        </div>
      </form>
      <p className="ui-field__hint account__since">
        {t('account.since', {
          date: new Intl.DateTimeFormat(i18n.language, { dateStyle: 'long' }).format(
            new Date(details.createdUtc),
          ),
        })}
      </p>
    </Panel>
  );
}

function Password({ details, onChanged }: { details: AccountDetails; onChanged: () => void }) {
  const { t } = useTranslation();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [done, setDone] = useState(false);
  const action = useAction();

  async function submit(event: FormEvent) {
    event.preventDefault();
    const ok = await action.run(() =>
      changePassword({
        currentPassword: details.hasPassword ? current : null,
        newPassword: next,
      }),
    );
    setDone(ok);
    if (ok) {
      setCurrent('');
      setNext('');
      onChanged();
    }
  }

  return (
    <Panel title={t('account.password')} headingLevel={2}>
      <form className="auth__form" onSubmit={(event) => void submit(event)}>
        {details.hasPassword ? (
          <Field label={t('account.currentPassword')}>
            <Input
              required
              type="password"
              autoComplete="current-password"
              value={current}
              onChange={(event) => setCurrent(event.target.value)}
            />
          </Field>
        ) : (
          <p>{t('account.passwordNone')}</p>
        )}
        <Field
          label={t('auth.newPassword')}
          hint={t('auth.passwordHint', { count: minPasswordLength })}
        >
          <Input
            required
            type="password"
            minLength={minPasswordLength}
            autoComplete="new-password"
            value={next}
            onChange={(event) => setNext(event.target.value)}
          />
        </Field>
        <ActionError action={action} />
        <div className="auth__row">
          <Button type="submit" disabled={action.busy}>
            {details.hasPassword ? t('account.changePassword') : t('account.setPassword')}
          </Button>
          <span role="status">{done && t('account.passwordChanged')}</span>
        </div>
      </form>
    </Panel>
  );
}

function Logins({
  details,
  providers,
  onChange,
}: {
  details: AccountDetails;
  providers: readonly string[];
  onChange: (details: AccountDetails) => void;
}) {
  const { t } = useTranslation();
  const action = useAction();
  // Um serviço ligado continua na lista mesmo se o servidor não o oferece mais: dá para desligar.
  const all = [...new Set([...providers, ...details.logins])];

  return (
    <Panel title={t('account.logins')} headingLevel={2}>
      {all.length === 0 && <p>{t('account.loginsNone')}</p>}
      <ul className="account__logins">
        {all.map((provider) => {
          const name = translateDynamic(t, `auth.providers.${provider}`, provider);
          const linked = details.logins.includes(provider);
          return (
            <li key={provider} className="account__login">
              <span>
                {name}
                {linked && ` · ${t('account.linked')}`}
              </span>
              {linked ? (
                <Button
                  size="sm"
                  disabled={action.busy}
                  onClick={() =>
                    void action.run(async () => {
                      await unlinkProvider(provider);
                      onChange({
                        ...details,
                        logins: details.logins.filter((other) => other !== provider),
                      });
                    })
                  }
                >
                  {t('account.unlink', { provider: name })}
                </Button>
              ) : (
                <form method="post" action={externalUrl(provider, accountPath, true)}>
                  <Button type="submit" size="sm">
                    {t('account.link', { provider: name })}
                  </Button>
                </form>
              )}
            </li>
          );
        })}
      </ul>
      <ActionError action={action} />
    </Panel>
  );
}

function DeleteAccount({ details }: { details: AccountDetails }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [confirmation, setConfirmation] = useState('');
  const action = useAction();
  const formId = useId();

  function close() {
    setOpen(false);
    setConfirmation('');
    action.clear();
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (await action.run(() => deleteAccount({ confirmation }))) {
      navigate('/');
      await refreshSession();
    }
  }

  return (
    <Panel title={t('account.delete')} headingLevel={2}>
      <p>{t('account.deleteText')}</p>
      <Button onClick={() => setOpen(true)} data-testid="delete-account">
        {t('account.deleteOpen')}
      </Button>
      <Dialog
        open={open}
        onClose={close}
        title={t('account.deleteTitle')}
        data-testid="delete-account-dialog"
        footer={
          <>
            <Button onClick={close}>{t('common.cancel')}</Button>
            <Button type="submit" form={formId} variant="primary" disabled={action.busy}>
              {t('account.deleteYes')}
            </Button>
          </>
        }
      >
        <form id={formId} className="auth__form" onSubmit={(event) => void submit(event)}>
          <p>{t('account.deleteText')}</p>
          <Field
            label={
              details.hasPassword
                ? t('account.deleteConfirmPassword')
                : t('account.deleteConfirmEmail')
            }
            error={action.error ? apiErrorText(t, action.error) : undefined}
          >
            <Input
              required
              data-autofocus
              type={details.hasPassword ? 'password' : 'email'}
              autoComplete={details.hasPassword ? 'current-password' : 'off'}
              value={confirmation}
              onChange={(event) => setConfirmation(event.target.value)}
            />
          </Field>
        </form>
      </Dialog>
    </Panel>
  );
}
