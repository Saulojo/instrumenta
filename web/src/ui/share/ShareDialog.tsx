import { Copy, Link2, Trash2, UserMinus } from 'lucide-react';
import { useCallback, useEffect, useId, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Button,
  Chip,
  ConfirmDialog,
  Dialog,
  Field,
  Input,
  Notice,
  SegmentedControl,
  Select,
} from '../../design/components';
import {
  InviteValidities,
  type PlantInviteInfo,
  type PlantPerson,
  type SharingResponse,
} from '../../net/contracts.generated';
import { errorCode } from '../../net/request';
import {
  createCode,
  fetchSharing,
  inviteEmail,
  removePerson,
  revokeInvite,
} from '../../net/sharing';
import { useAction } from '../account/useAction';
import { apiErrorText } from '../format';
import { joinLink } from '../links';

/** Intervalo para ver quem entrou pelo código com o diálogo aberto. */
export const sharingRefreshMs = 5000;

const validities = [
  { value: InviteValidities.day, key: 'share.validities.day' },
  { value: InviteValidities.week, key: 'share.validities.week' },
  { value: InviteValidities.untilRevoked, key: 'share.validities.untilRevoked' },
] as const;

type Uses = 'one' | 'many';

export interface ShareDialogProps {
  plantId: string;
  plantName: string;
  /** Contas com a planta aberta agora; sem a lista, não se marca ninguém. */
  present?: readonly (string | null)[] | undefined;
  onClose: () => void;
}

/**
 * Compartilhar a planta (T15, D46): convite por e-mail ou por código, com validade, e as pessoas com acesso. Todos
 * convidam e revogam; só quem criou a planta remove pessoas.
 */
export function ShareDialog({ plantId, plantName, present = [], onClose }: ShareDialogProps) {
  const { t, i18n } = useTranslation();
  const [sharing, setSharing] = useState<SharingResponse | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [email, setEmail] = useState('');
  const [invited, setInvited] = useState<string | null>(null);
  const [uses, setUses] = useState<Uses>('one');
  const [validity, setValidity] = useState<string>(InviteValidities.day);
  const [copied, setCopied] = useState<string | null>(null);
  const [removing, setRemoving] = useState<PlantPerson | null>(null);
  const inviting = useAction();
  const action = useAction();
  const emailForm = useId();

  const load = useCallback(
    async (signal?: AbortSignal) => {
      try {
        const response = await fetchSharing(plantId, signal);
        if (signal?.aborted) return;
        setSharing(response);
        setLoadError(null);
      } catch (reason) {
        if (!signal?.aborted) setLoadError(errorCode(reason));
      }
    },
    [plantId],
  );

  useEffect(() => {
    const controller = new AbortController();
    const refresh = () => void load(controller.signal);
    const first = setTimeout(refresh, 0);
    const timer = setInterval(refresh, sharingRefreshMs);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
      controller.abort();
    };
  }, [load]);

  async function perform(change: () => Promise<unknown>) {
    await action.run(async () => void (await change()));
    await load();
  }

  async function invite(event: FormEvent) {
    event.preventDefault();
    const address = email.trim();
    setInvited(null);
    if (await inviting.run(() => inviteEmail(plantId, address))) {
      setInvited(address);
      setEmail('');
      await load();
    }
  }

  function copy(text: string, done: string) {
    void navigator.clipboard?.writeText(text).then(
      () => setCopied(done),
      () => setCopied(null),
    );
  }

  const date = new Intl.DateTimeFormat(i18n.language, { dateStyle: 'short', timeStyle: 'short' });
  const expiry = (invitation: PlantInviteInfo) =>
    invitation.expiresUtc
      ? t('share.expires', { when: date.format(new Date(invitation.expiresUtc)) })
      : t('share.untilRevoked');
  const codes = sharing?.invites.filter((i) => i.code !== null) ?? [];
  const emails = sharing?.invites.filter((i) => i.code === null) ?? [];
  const error = action.error ?? loadError;

  return (
    <Dialog
      open
      onClose={onClose}
      title={t('share.title', { plant: plantName })}
      className="share"
      data-testid="share-dialog"
      footer={<Button onClick={onClose}>{t('common.close')}</Button>}
    >
      <div className="share__body">
        <p className="share__intro">{t('share.intro')}</p>
        {error && <Notice live="alert">{apiErrorText(t, error)}</Notice>}

        <form id={emailForm} className="share__row" onSubmit={(event) => void invite(event)}>
          <Field
            label={t('share.inviteLabel')}
            className="share__email"
            error={inviting.error ? apiErrorText(t, inviting.error) : undefined}
          >
            <Input
              type="email"
              required
              autoComplete="off"
              placeholder={t('share.invitePlaceholder')}
              value={email}
              onChange={(event) => setEmail(event.target.value)}
            />
          </Field>
          <Button type="submit" variant="primary" disabled={inviting.busy}>
            {t('share.invite')}
          </Button>
        </form>
        <p className="share__sent" role="status" data-testid="invite-sent">
          {invited && t('share.invited', { email: invited })}
        </p>

        <section className="share__codes" aria-labelledby={`${emailForm}-codes`}>
          <h3 id={`${emailForm}-codes`} className="share__heading">
            {t('share.byCode')}
          </h3>
          <div className="share__row">
            <SegmentedControl<Uses>
              label={t('share.usesLegend')}
              value={uses}
              options={[
                { value: 'one', label: t('share.usesOne'), testId: 'share-uses-one' },
                { value: 'many', label: t('share.usesMany'), testId: 'share-uses-many' },
              ]}
              onChange={setUses}
            />
            <Field label={t('share.validity')} className="share__validity">
              <Select value={validity} onChange={(event) => setValidity(event.target.value)}>
                {validities.map((v) => (
                  <option key={v.value} value={v.value}>
                    {t(v.key)}
                  </option>
                ))}
              </Select>
            </Field>
            <Button
              disabled={action.busy}
              data-testid="share-generate"
              onClick={() =>
                void perform(() => createCode(plantId, { singleUse: uses === 'one', validity }))
              }
            >
              {t('share.generate')}
            </Button>
          </div>
          {codes.length > 0 && (
            <ul className="share__list" aria-label={t('share.activeCodes')}>
              {codes.map((invitation) => {
                const code = invitation.code ?? '';
                return (
                  <li key={invitation.id} className="share__code" data-testid="share-code">
                    <span className="share__code-text" data-testid="share-code-text">
                      {code}
                    </span>
                    <span className="share__meta">
                      {invitation.singleUse ? t('share.codeOne') : t('share.codeMany')} ·{' '}
                      {expiry(invitation)}
                    </span>
                    <span className="share__actions">
                      <Button
                        size="sm"
                        icon={Copy}
                        onClick={() => copy(code, t('share.codeCopied'))}
                      >
                        {t('share.copyCode')}
                      </Button>
                      <Button
                        size="sm"
                        icon={Link2}
                        onClick={() => copy(joinLink(code), t('share.linkCopied'))}
                      >
                        {t('share.copyLink')}
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        icon={Trash2}
                        iconOnly
                        disabled={action.busy}
                        data-testid="share-revoke"
                        onClick={() => void perform(() => revokeInvite(plantId, invitation.id))}
                      >
                        {t('share.revokeCode', { code })}
                      </Button>
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
          <p className="ui-field__hint">{t('share.codeHelp')}</p>
          <p className="ui-visually-hidden" role="status">
            {copied}
          </p>
        </section>

        <section aria-labelledby={`${emailForm}-people`}>
          <h3 id={`${emailForm}-people`} className="share__heading">
            {t('share.people')}
            {sharing && (
              <span className="share__meta">
                {' '}
                {t('share.peopleCount', {
                  count: sharing.people.length,
                  max: sharing.maxPeople,
                })}
              </span>
            )}
          </h3>
          {!sharing && !loadError && <p role="status">{t('common.loading')}</p>}
          {sharing && (
            <ul className="share__list">
              {sharing.people.map((person) => (
                <li key={person.accountId} className="share__person" data-testid="share-person">
                  <span className="share__name">
                    {person.you ? t('share.you', { name: person.name }) : person.name}{' '}
                    {person.owner && <span className="share__meta">{t('share.creator')}</span>}{' '}
                    {present.includes(person.accountId) && <Chip>{t('share.here')}</Chip>}
                  </span>
                  {sharing.mine && !person.owner && (
                    <Button
                      size="sm"
                      icon={UserMinus}
                      aria-label={t('share.removePerson', { name: person.name })}
                      onClick={() => setRemoving(person)}
                    >
                      {t('share.remove')}
                    </Button>
                  )}
                </li>
              ))}
              {emails.map((invitation) => (
                <li key={invitation.id} className="share__person" data-testid="share-email">
                  <span className="share__name">
                    {invitation.email ?? t('share.emailBy', { name: invitation.createdBy })}{' '}
                    <span className="share__meta">
                      {t('share.invitePending')} · {expiry(invitation)}
                    </span>
                  </span>
                  <Button
                    size="sm"
                    disabled={action.busy}
                    onClick={() => void perform(() => revokeInvite(plantId, invitation.id))}
                  >
                    {t('share.cancelInvite')}
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {removing && (
        <ConfirmDialog
          open
          title={t('share.removeTitle', { name: removing.name })}
          confirmLabel={t('share.remove')}
          onCancel={() => setRemoving(null)}
          onConfirm={() => {
            setRemoving(null);
            void perform(() => removePerson(plantId, removing.accountId));
          }}
          data-testid="remove-person-dialog"
        >
          <p>{t('share.removeText')}</p>
        </ConfirmDialog>
      )}
    </Dialog>
  );
}
