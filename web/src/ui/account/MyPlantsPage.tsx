import { Copy, Download, FileText, LogOut, Pencil, Trash2, UserPlus } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import {
  Button,
  Chip,
  ConfirmDialog,
  MenuButton,
  Notice,
  SegmentedControl,
  Table,
  type MenuEntry,
} from '../../design/components';
import { deletePlant, duplicatePlant, errorCode, fetchPlants, renamePlant } from '../../net/api';
import {
  ApiErrorCodes,
  PlantStatuses,
  type PlantSummary,
  type ReceivedInvite,
} from '../../net/contracts.generated';
import { refreshSession } from '../../net/session';
import { acceptInvite, declineInvite, fetchInvites, removePerson } from '../../net/sharing';
import { AppLink } from '../AppLink';
import { apiErrorText, translateDynamic } from '../format';
import { plantsPath, scenariosPath } from '../links';
import { ioMapPath, navigate, plantPath } from '../navigation';
import { CodeForm } from '../share/CodeForm';
import { ShareDialog } from '../share/ShareDialog';
import { PlantNameDialog } from './PlantNameDialog';
import { RequireAccount } from './RequireAccount';
import { TrialsDialog } from './TrialsDialog';
import { useAction } from './useAction';

/** Intervalo para atualizar a lista: situação, mestres e última atividade mudam no servidor. */
const refreshMs = 15_000;

type OpenDialog = {
  kind: 'share' | 'rename' | 'duplicate' | 'trials' | 'delete' | 'leave';
  plant: PlantSummary;
};

type Filter = 'mine' | 'shared' | 'classes';

/**
 * Minhas plantas (T14): as salvas da conta, em execução ou hibernando, as que outras pessoas compartilharam, a
 * temporária deste navegador e os convites por responder. O código de convite entra aqui também.
 */
export function MyPlantsPage() {
  return (
    <RequireAccount path={plantsPath}>
      {(account) => <MyPlants accountId={account.id} />}
    </RequireAccount>
  );
}

function MyPlants({ accountId }: { accountId: string }) {
  const { t, i18n } = useTranslation();
  const [plants, setPlants] = useState<PlantSummary[] | null>(null);
  const [invites, setInvites] = useState<ReceivedInvite[]>([]);
  const [filter, setFilter] = useState<Filter | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [dialog, setDialog] = useState<OpenDialog | null>(null);
  const action = useAction();

  const load = useCallback(async (signal?: AbortSignal) => {
    try {
      const [list, received] = await Promise.all([fetchPlants(signal), fetchInvites(signal)]);
      if (signal?.aborted) return;
      setPlants(list);
      setInvites(received);
      setLoadError(null);
    } catch (reason) {
      if (!signal?.aborted) setLoadError(errorCode(reason));
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const refresh = () => void load(controller.signal);
    // Fora do corpo do efeito: a primeira consulta também só muda o estado quando a resposta chega.
    const first = setTimeout(refresh, 0);
    const timer = setInterval(refresh, refreshMs);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
      controller.abort();
    };
  }, [load]);

  const nameOf = (plant: PlantSummary) =>
    plant.name ?? translateDynamic(t, `scenarios.names.${plant.scenarioId}`, plant.scenarioId);
  const date = new Intl.DateTimeFormat(i18n.language, { dateStyle: 'short', timeStyle: 'short' });
  const error = action.error ?? loadError;

  /** Executa e atualiza a lista, tenha dado certo ou não (a planta pode ter mudado em outra aba). */
  async function perform(change: () => Promise<void>) {
    await action.run(change);
    await load();
  }

  function actionsOf(plant: PlantSummary): MenuEntry[] {
    const running = plant.status !== PlantStatuses.hibernated;
    const open = (kind: OpenDialog['kind']) => () => setDialog({ kind, plant });
    const ioMap: MenuEntry[] = running
      ? [
          {
            id: 'io-map',
            label: t('myPlants.ioMap'),
            icon: FileText,
            hint: t('common.opensNewTab'),
            href: ioMapPath(plant.id),
            target: '_blank',
          },
        ]
      : [];
    if (!plant.saved) {
      return [
        ...ioMap,
        'separator',
        { id: 'end', label: t('myPlants.end'), icon: Trash2, onSelect: open('delete') },
      ];
    }
    if (plant.activity) {
      // É da atividade (D87): não se exclui, renomeia, duplica nem compartilha.
      return [
        { id: 'trials', label: t('myPlants.trials'), icon: Download, onSelect: open('trials') },
        ...ioMap,
      ];
    }
    return [
      { id: 'share', label: t('share.menu'), icon: UserPlus, onSelect: open('share') },
      { id: 'rename', label: t('myPlants.rename'), icon: Pencil, onSelect: open('rename') },
      { id: 'duplicate', label: t('myPlants.duplicate'), icon: Copy, onSelect: open('duplicate') },
      { id: 'trials', label: t('myPlants.trials'), icon: Download, onSelect: open('trials') },
      ...ioMap,
      'separator',
      plant.mine
        ? { id: 'delete', label: t('myPlants.delete'), icon: Trash2, onSelect: open('delete') }
        : { id: 'leave', label: t('myPlants.leave'), icon: LogOut, onSelect: open('leave') },
    ];
  }

  const mine = plants?.filter((p) => p.mine) ?? [];
  const shared = plants?.filter((p) => !p.mine && !p.activity) ?? [];
  const classes = plants?.filter((p) => p.activity) ?? [];
  // Sem escolha, começa pelas próprias; quem só tem plantas de outros já as vê.
  const groups: Record<Filter, PlantSummary[]> = { mine, shared, classes };
  const filters = (['mine', 'shared', 'classes'] as const).filter(
    (f) => f === 'mine' || groups[f].length > 0,
  );
  const active: Filter =
    filter && filters.includes(filter)
      ? filter
      : (filters.find((f) => groups[f].length > 0) ?? 'mine');
  const shown = groups[active];

  const close = () => setDialog(null);
  return (
    <div className="page my-plants">
      <header className="page__header my-plants__header">
        <h1 className="page__title">{t('myPlants.heading')}</h1>
        <div className="my-plants__tools">
          <CodeForm />
          <AppLink to={scenariosPath} className="ui-button ui-button--primary">
            {t('myPlants.newPlant')}
          </AppLink>
        </div>
      </header>
      {error && (
        <Notice
          live="alert"
          actions={
            error === ApiErrorCodes.notSignedIn ? (
              <button type="button" className="ui-button" onClick={() => void refreshSession()}>
                {t('nav.signIn')}
              </button>
            ) : undefined
          }
        >
          {apiErrorText(t, error)}
        </Notice>
      )}
      {invites.length > 0 && (
        <div className="my-plants__invites">
          {invites.map((invite) => (
            <Notice
              key={invite.id}
              icon={UserPlus}
              data-testid="received-invite"
              actions={
                <>
                  <Button
                    size="sm"
                    disabled={action.busy}
                    onClick={() => void perform(() => declineInvite(invite.id))}
                  >
                    {t('myPlants.declineInvite')}
                  </Button>
                  <Button
                    size="sm"
                    variant="primary"
                    disabled={action.busy}
                    onClick={() =>
                      void perform(async () => {
                        navigate(plantPath((await acceptInvite(invite.id)).plantId));
                      })
                    }
                  >
                    {t('myPlants.acceptInvite')}
                  </Button>
                </>
              }
            >
              <p>
                <Trans
                  i18nKey="myPlants.invite"
                  values={{ name: invite.invitedBy, plant: invite.plantName }}
                  components={{ strong: <strong /> }}
                />
              </p>
            </Notice>
          ))}
        </div>
      )}
      {filters.length > 1 && (
        <SegmentedControl<Filter>
          className="my-plants__filter"
          label={t('myPlants.filtersLabel')}
          value={active}
          options={filters.map((f) => ({
            value: f,
            label: t(`myPlants.tabs.${f}`, { count: groups[f].length }),
            testId: `filter-${f}`,
          }))}
          onChange={setFilter}
        />
      )}
      {!plants && !loadError && <p role="status">{t('common.loading')}</p>}
      {plants && shown.length === 0 && <p>{t('myPlants.empty')}</p>}
      {shown.length > 0 && (
        <Table caption={t('myPlants.heading')} captionHidden>
          <thead>
            <tr>
              <th scope="col">{t('myPlants.columns.plant')}</th>
              <th scope="col">{t('myPlants.columns.status')}</th>
              <th scope="col">{t('myPlants.columns.master')}</th>
              <th scope="col">{t('myPlants.columns.lastActivity')}</th>
              <th scope="col">{t('myPlants.columns.people')}</th>
              <th scope="col">{t('common.actions')}</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((plant) => (
              <tr key={plant.id} data-testid="plant-row" data-status={plant.status}>
                <th scope="row">
                  <AppLink to={plantPath(plant.id)}>{nameOf(plant)}</AppLink>{' '}
                  {!plant.saved && <Chip>{t('myPlants.status.temporary')}</Chip>}
                  {plant.activity && (
                    <span className="my-plants__owner">
                      {t('myPlants.fromClass', {
                        name: plant.activity.className,
                        group: plant.activity.group,
                      })}
                    </span>
                  )}
                  {plant.ownerName && (
                    <span className="my-plants__owner">
                      {t('myPlants.from', { name: plant.ownerName })}
                    </span>
                  )}
                </th>
                <td>
                  {plant.status === PlantStatuses.hibernated
                    ? t('myPlants.status.hibernated')
                    : translateDynamic(t, `plant.status.${plant.status}`, plant.status)}
                </td>
                <td className="ui-table__mono">
                  {plant.masters.length > 0 ? plant.masters.join(', ') : t('myPlants.masterNone')}
                </td>
                <td>{date.format(new Date(plant.lastActivityUtc))}</td>
                <td>
                  {plant.people > 1
                    ? t('myPlants.people.youAndMore', { count: plant.people - 1 })
                    : t('myPlants.people.onlyYou')}
                </td>
                <td>
                  <span className="my-plants__actions">
                    <AppLink
                      to={plantPath(plant.id)}
                      className="ui-button ui-button--sm"
                      aria-label={`${t('myPlants.open')} ${nameOf(plant)}`}
                    >
                      {t('myPlants.open')}
                    </AppLink>
                    <MenuButton
                      size="sm"
                      alignEnd
                      items={actionsOf(plant)}
                      menuLabel={t('myPlants.moreActions', { plant: nameOf(plant) })}
                      data-testid={`plant-actions-${plant.id}`}
                    >
                      {t('common.actions')}
                    </MenuButton>
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
      <p className="page__intro">{t('myPlants.hibernateHint')}</p>

      {dialog?.kind === 'share' && (
        <ShareDialog
          plantId={dialog.plant.id}
          plantName={nameOf(dialog.plant)}
          onClose={() => {
            close();
            void load();
          }}
        />
      )}
      {dialog?.kind === 'leave' && (
        <ConfirmDialog
          open
          title={t('myPlants.leaveTitle')}
          confirmLabel={t('myPlants.leaveYes')}
          onCancel={close}
          onConfirm={() => {
            close();
            void perform(() => removePerson(dialog.plant.id, accountId));
          }}
          data-testid="leave-plant-dialog"
        >
          <p>{t('myPlants.leaveText')}</p>
        </ConfirmDialog>
      )}
      {dialog?.kind === 'rename' && (
        <PlantNameDialog
          title={t('myPlants.renameTitle')}
          initialName={nameOf(dialog.plant)}
          confirmLabel={t('common.save')}
          onSubmit={async (name) => {
            await renamePlant(dialog.plant.id, name);
            await load();
          }}
          onClose={close}
        />
      )}
      {dialog?.kind === 'duplicate' && (
        <PlantNameDialog
          title={t('myPlants.duplicateTitle')}
          text={t('myPlants.duplicateText')}
          initialName={t('myPlants.copyName', { name: nameOf(dialog.plant) }).slice(0, 80)}
          confirmLabel={t('myPlants.duplicateYes')}
          onSubmit={async (name) => {
            await duplicatePlant(dialog.plant.id, name);
            await load();
          }}
          onClose={close}
        />
      )}
      {dialog?.kind === 'trials' && (
        <TrialsDialog
          plantId={dialog.plant.id}
          name={nameOf(dialog.plant)}
          locked={dialog.plant.activity?.trialsLocked}
          onClose={close}
        />
      )}
      {dialog?.kind === 'delete' && (
        <ConfirmDialog
          open
          title={dialog.plant.saved ? t('myPlants.deleteTitle') : t('myPlants.endTitle')}
          confirmLabel={dialog.plant.saved ? t('myPlants.deleteYes') : t('myPlants.endYes')}
          onCancel={close}
          onConfirm={() => {
            close();
            void perform(() => deletePlant(dialog.plant.id));
          }}
          data-testid="delete-plant-dialog"
        >
          <p>
            {dialog.plant.saved ? (
              <Trans
                i18nKey="myPlants.deleteText"
                values={{ name: nameOf(dialog.plant) }}
                components={{ strong: <strong /> }}
              />
            ) : (
              t('myPlants.endText')
            )}
          </p>
          {dialog.plant.people > 1 && <p>{t('myPlants.deleteShared')}</p>}
        </ConfirmDialog>
      )}
    </div>
  );
}
