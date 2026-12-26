import { Copy, Download, FileText, Moon, Pencil, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import {
  Chip,
  ConfirmDialog,
  MenuButton,
  Notice,
  Table,
  type MenuEntry,
} from '../../design/components';
import {
  deletePlant,
  duplicatePlant,
  errorCode,
  fetchPlants,
  hibernatePlant,
  renamePlant,
} from '../../net/api';
import { ApiErrorCodes, PlantStatuses, type PlantSummary } from '../../net/contracts.generated';
import { refreshSession } from '../../net/session';
import { AppLink } from '../AppLink';
import { apiErrorText, translateDynamic } from '../format';
import { plantsPath, scenariosPath } from '../links';
import { ioMapPath, plantPath } from '../navigation';
import { PlantNameDialog } from './PlantNameDialog';
import { RequireAccount } from './RequireAccount';
import { TrialsDialog } from './TrialsDialog';
import { useAction } from './useAction';

/** Intervalo para atualizar a lista: situação, mestres e última atividade mudam no servidor. */
const refreshMs = 15_000;

type OpenDialog = { kind: 'rename' | 'duplicate' | 'trials' | 'delete'; plant: PlantSummary };

/** Minhas plantas (T14): as salvas da conta, em execução ou hibernando, e a temporária deste navegador. */
export function MyPlantsPage() {
  return <RequireAccount path={plantsPath}>{() => <MyPlants />}</RequireAccount>;
}

function MyPlants() {
  const { t, i18n } = useTranslation();
  const [plants, setPlants] = useState<PlantSummary[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [dialog, setDialog] = useState<OpenDialog | null>(null);
  const action = useAction();

  const load = useCallback(async (signal?: AbortSignal) => {
    try {
      const list = await fetchPlants(signal);
      if (signal?.aborted) return;
      setPlants(list);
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
    return [
      { id: 'rename', label: t('myPlants.rename'), icon: Pencil, onSelect: open('rename') },
      { id: 'duplicate', label: t('myPlants.duplicate'), icon: Copy, onSelect: open('duplicate') },
      { id: 'trials', label: t('myPlants.trials'), icon: Download, onSelect: open('trials') },
      ...ioMap,
      ...(running
        ? [
            {
              id: 'hibernate',
              label: t('myPlants.hibernate'),
              icon: Moon,
              onSelect: () => void perform(() => hibernatePlant(plant.id)),
            },
          ]
        : []),
      'separator',
      { id: 'delete', label: t('myPlants.delete'), icon: Trash2, onSelect: open('delete') },
    ];
  }

  const close = () => setDialog(null);
  return (
    <div className="page my-plants">
      <header className="page__header my-plants__header">
        <h1 className="page__title">{t('myPlants.heading')}</h1>
        <AppLink to={scenariosPath} className="ui-button ui-button--primary">
          {t('myPlants.newPlant')}
        </AppLink>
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
      {!plants && !loadError && <p role="status">{t('common.loading')}</p>}
      {plants?.length === 0 && <p>{t('myPlants.empty')}</p>}
      {plants && plants.length > 0 && (
        <Table caption={t('myPlants.heading')} captionHidden>
          <thead>
            <tr>
              <th scope="col">{t('myPlants.columns.plant')}</th>
              <th scope="col">{t('myPlants.columns.status')}</th>
              <th scope="col">{t('myPlants.columns.master')}</th>
              <th scope="col">{t('myPlants.columns.lastActivity')}</th>
              <th scope="col">{t('common.actions')}</th>
            </tr>
          </thead>
          <tbody>
            {plants.map((plant) => (
              <tr key={plant.id} data-testid="plant-row" data-status={plant.status}>
                <th scope="row">
                  <AppLink to={plantPath(plant.id)}>{nameOf(plant)}</AppLink>{' '}
                  {!plant.saved && <Chip>{t('myPlants.status.temporary')}</Chip>}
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
        <TrialsDialog plantId={dialog.plant.id} name={nameOf(dialog.plant)} onClose={close} />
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
        </ConfirmDialog>
      )}
    </div>
  );
}
