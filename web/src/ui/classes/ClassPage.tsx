import { Copy, Download, Eye, LogOut, Pencil, Plus, RefreshCw, Trash2 } from 'lucide-react';
import type { TFunction } from 'i18next';
import { useCallback, useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import {
  Button,
  ConfirmDialog,
  MenuButton,
  Notice,
  SegmentedControl,
  ToastProvider,
  useToast,
  type MenuEntry,
} from '../../design/components';
import {
  activityTrialsUrl,
  changeClassCode,
  createActivity,
  deleteActivity,
  deleteClass,
  fetchClass,
  openActivity,
  removeStudent,
  updateActivity,
  updateClass,
} from '../../net/classes';
import {
  ActivityStatuses,
  ApiErrorCodes,
  type ActivityInfo,
  type ClassDetails,
} from '../../net/contracts.generated';
import { RequireAccount } from '../account/RequireAccount';
import { useAction, type Action } from '../account/useAction';
import { AppLink } from '../AppLink';
import { faultLabel } from '../faults';
import { apiErrorText, translateDynamic } from '../format';
import { activityLivePath, classesPath, classPath, joinLink } from '../links';
import { navigate, plantPath } from '../navigation';
import { useScenarios } from '../scenarios/useScenarios';
import { ActivityDialog } from './ActivityDialog';
import { ClassNameDialog } from './ClassNameDialog';
import { LiveCounts } from './LiveCounts';
import { StudentsSection } from './StudentsSection';
import { usePolled } from './usePolled';
import './classes.css';

type OpenDialog =
  | { kind: 'edit' | 'code' | 'delete' | 'leave' | 'new-activity' }
  | { kind: 'edit-activity' | 'delete-activity'; activity: ActivityInfo };

/** Uma turma (T17): o professor cria atividades e monta equipes; o aluno abre a planta de cada atividade. */
export function ClassPage({ classId }: { classId: string }) {
  return (
    <RequireAccount path={classPath(classId)}>
      {(account) => (
        <ToastProvider>
          <ClassScreen classId={classId} accountId={account.id} />
        </ToastProvider>
      )}
    </RequireAccount>
  );
}

function ClassScreen({ classId, accountId }: { classId: string; accountId: string }) {
  const { t } = useTranslation();
  const toast = useToast();
  const fetcher = useCallback((signal?: AbortSignal) => fetchClass(classId, signal), [classId]);
  const { data: school, error, reload } = usePolled(fetcher);
  const catalog = useScenarios();
  const scenarios = catalog.kind === 'ok' ? catalog.scenarios : null;
  const [section, setSection] = useState<'activities' | 'students'>('activities');
  const [dialog, setDialog] = useState<OpenDialog | null>(null);
  const action = useAction();
  const close = () => setDialog(null);

  /** Executa e atualiza a turma, tenha dado certo ou não (outra pessoa pode tê-la mudado). */
  async function perform(change: () => Promise<void>): Promise<boolean> {
    const ok = await action.run(change);
    await reload();
    return ok;
  }

  const gone = error === ApiErrorCodes.classNotFound;
  return (
    <div className="page">
      <nav aria-label={t('common.breadcrumb')}>
        <AppLink to={classesPath} className="class-link">
          {t('classes.heading')}
        </AppLink>
      </nav>
      {error && <Notice live="alert">{apiErrorText(t, error)}</Notice>}
      {!school && !error && <p role="status">{t('common.loading')}</p>}
      {school && !gone && (
        <>
          <header className="page__header class-header">
            <div>
              <h1 className="page__title">{school.name}</h1>
              <p className="class-muted">
                {[
                  school.term,
                  school.teaching ? null : t('classes.teacher', { name: school.teacherName }),
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </p>
            </div>
            <div className="class-row class-row--end">
              {school.code && (
                <>
                  <span className="class-code">
                    {t('classes.code')}{' '}
                    <strong className="ui-value" data-testid="class-code">
                      {school.code}
                    </strong>
                  </span>
                  <Button
                    icon={Copy}
                    data-testid="copy-class-link"
                    onClick={() =>
                      void navigator.clipboard
                        .writeText(joinLink(school.code ?? ''))
                        .then(() => toast.show(t('classes.linkCopied')))
                    }
                  >
                    {t('classes.copyLink')}
                  </Button>
                </>
              )}
              <MenuButton
                alignEnd
                menuLabel={t('classes.menu')}
                items={classMenu(t, school, setDialog)}
                data-testid="class-menu"
              >
                {t('common.actions')}
              </MenuButton>
            </div>
          </header>

          {school.teaching && (
            <SegmentedControl
              className="my-plants__filter"
              label={t('classes.sectionsLabel')}
              value={section}
              options={[
                {
                  value: 'activities',
                  label: t('classes.sections.activities', { count: school.activities.length }),
                },
                {
                  value: 'students',
                  label: t('classes.sections.students', { count: school.students.length }),
                  testId: 'section-students',
                },
              ]}
              onChange={setSection}
            />
          )}

          {school.teaching && section === 'students' ? (
            <StudentsSection school={school} action={action} perform={perform} />
          ) : (
            <section className="class-section" aria-labelledby="class-activities">
              <div className="class-header">
                <h2 id="class-activities" className="class-section__title">
                  {t('classes.activitiesHeading')}
                </h2>
                {school.teaching && (
                  <Button
                    variant="primary"
                    icon={Plus}
                    disabled={!scenarios}
                    data-testid="new-activity"
                    onClick={() => setDialog({ kind: 'new-activity' })}
                  >
                    {t('classes.activity.newTitle')}
                  </Button>
                )}
              </div>
              {action.error && <Notice live="alert">{apiErrorText(t, action.error)}</Notice>}
              {school.activities.length === 0 && <p>{t('classes.noActivities')}</p>}
              {school.activities.map((activity) => (
                <ActivityCard
                  key={activity.id}
                  school={school}
                  activity={activity}
                  action={action}
                  onDialog={setDialog}
                />
              ))}
            </section>
          )}
        </>
      )}

      {school && dialog?.kind === 'edit' && (
        <ClassNameDialog
          title={t('classes.editTitle')}
          confirmLabel={t('common.save')}
          initial={school}
          onSubmit={async (values) => {
            await updateClass(classId, values);
            await reload();
          }}
          onClose={close}
        />
      )}
      {dialog?.kind === 'code' && (
        <ConfirmDialog
          open
          title={t('classes.changeCodeTitle')}
          confirmLabel={t('classes.changeCodeYes')}
          onCancel={close}
          onConfirm={() => {
            close();
            void perform(() => changeClassCode(classId));
          }}
        >
          <p>{t('classes.changeCodeText')}</p>
        </ConfirmDialog>
      )}
      {school && dialog?.kind === 'delete' && (
        <ConfirmDialog
          open
          title={t('classes.deleteTitle')}
          confirmLabel={t('classes.deleteYes')}
          onCancel={close}
          onConfirm={() => {
            close();
            void action.run(() => deleteClass(classId)).then((ok) => ok && navigate(classesPath));
          }}
        >
          <p>
            <Trans
              i18nKey="classes.deleteText"
              values={{ name: school.name }}
              components={{ strong: <strong /> }}
            />
          </p>
        </ConfirmDialog>
      )}
      {dialog?.kind === 'leave' && (
        <ConfirmDialog
          open
          title={t('classes.leaveTitle')}
          confirmLabel={t('classes.leaveYes')}
          onCancel={close}
          onConfirm={() => {
            close();
            void action
              .run(() => removeStudent(classId, accountId))
              .then((ok) => ok && navigate(classesPath));
          }}
        >
          <p>{t('classes.leaveText')}</p>
        </ConfirmDialog>
      )}
      {scenarios && (dialog?.kind === 'new-activity' || dialog?.kind === 'edit-activity') && (
        <ActivityDialog
          scenarios={scenarios}
          activity={dialog.kind === 'edit-activity' ? dialog.activity : undefined}
          onSubmit={async (request) => {
            if (dialog.kind === 'edit-activity')
              await updateActivity(classId, dialog.activity.id, request);
            else await createActivity(classId, request);
            await reload();
          }}
          onClose={close}
        />
      )}
      {dialog?.kind === 'delete-activity' && (
        <ConfirmDialog
          open
          title={t('classes.activity.deleteTitle')}
          confirmLabel={t('classes.deleteYes')}
          onCancel={close}
          onConfirm={() => {
            close();
            void perform(() => deleteActivity(classId, dialog.activity.id));
          }}
        >
          <p>
            <Trans
              i18nKey="classes.activity.deleteText"
              values={{ name: dialog.activity.name }}
              components={{ strong: <strong /> }}
            />
          </p>
        </ConfirmDialog>
      )}
    </div>
  );
}

function classMenu(
  t: TFunction,
  school: ClassDetails,
  open: (dialog: OpenDialog) => void,
): MenuEntry[] {
  if (!school.teaching) {
    return [
      {
        id: 'leave',
        label: t('classes.leave'),
        icon: LogOut,
        onSelect: () => open({ kind: 'leave' }),
      },
    ];
  }
  return [
    { id: 'edit', label: t('classes.edit'), icon: Pencil, onSelect: () => open({ kind: 'edit' }) },
    {
      id: 'code',
      label: t('classes.changeCode'),
      icon: RefreshCw,
      onSelect: () => open({ kind: 'code' }),
    },
    'separator',
    {
      id: 'delete',
      label: t('classes.delete'),
      icon: Trash2,
      onSelect: () => open({ kind: 'delete' }),
    },
  ];
}

function ActivityCard({
  school,
  activity,
  action,
  onDialog,
}: {
  school: ClassDetails;
  activity: ActivityInfo;
  action: Action;
  onDialog: (dialog: OpenDialog) => void;
}) {
  const { t, i18n } = useTranslation();
  const toast = useToast();
  const date = new Intl.DateTimeFormat(i18n.language, { dateStyle: 'short', timeStyle: 'short' });
  const when = (utc: string) => date.format(new Date(utc));
  const open = activity.status === ActivityStatuses.open;
  const team = school.teams[0];
  const partners = school.students.filter((s) => !s.you).map((s) => s.name);
  const withoutTeam = activity.perTeam && !school.teaching && !team;

  const schedule =
    activity.status === ActivityStatuses.scheduled && activity.opensUtc
      ? t('classes.activity.startsAt', { date: when(activity.opensUtc) })
      : activity.status === ActivityStatuses.closed && activity.closesUtc
        ? t('classes.activity.closedAt', { date: when(activity.closesUtc) })
        : activity.closesUtc
          ? t('classes.activity.until', { date: when(activity.closesUtc) })
          : t('classes.activity.noEnd');

  return (
    <article
      className="class-activity"
      aria-label={activity.name}
      data-testid="activity"
      data-status={activity.status}
    >
      <div className="class-activity__text">
        <h3 className="class-card__name">{activity.name}</h3>
        <span className="class-muted">
          {[
            translateDynamic(t, `scenarios.names.${activity.scenarioId}`, activity.scenarioId),
            activity.perTeam
              ? t('classes.activity.perTeam', { count: activity.groups })
              : t('classes.activity.perStudent', { count: activity.groups }),
            translateDynamic(t, `settings.values.format.${activity.format}`, activity.format),
            activity.diagnosticsEnabled ? null : t('classes.activity.diagnosticsOff'),
            activity.initialFault &&
              t('classes.activity.startsWithFault', {
                tag: activity.initialFault.signal,
                fault: faultLabel(t, activity.initialFault.fault),
              }),
          ]
            .filter(Boolean)
            .join(' · ')}
        </span>
        <span>{schedule}</span>
        {activity.live && open && <LiveCounts live={activity.live} />}
        {!school.teaching && activity.perTeam && (
          <span data-testid="your-team">
            {!team
              ? t('classes.activity.noTeam')
              : partners.length > 0
                ? t('classes.activity.yourTeam', {
                    team: team.name,
                    partners: new Intl.ListFormat(i18n.language).format(partners),
                  })
                : t('classes.activity.yourTeamAlone', { team: team.name })}
          </span>
        )}
      </div>
      <div className="class-row class-row--end">
        {school.teaching ? (
          <>
            <AppLink
              to={activityLivePath(school.id, activity.id)}
              className="ui-button ui-button--primary"
              data-testid="follow-live"
            >
              <Eye size={18} aria-hidden="true" />
              {t('classes.activity.follow')}
            </AppLink>
            <MenuButton
              alignEnd
              menuLabel={t('classes.activity.menu', { name: activity.name })}
              items={[
                {
                  id: 'edit',
                  label: t('classes.edit'),
                  icon: Pencil,
                  onSelect: () => onDialog({ kind: 'edit-activity', activity }),
                },
                ...(activity.plants > 0
                  ? [
                      {
                        id: 'trials',
                        label: t('classPanel.exportLast'),
                        icon: Download,
                        href: activityTrialsUrl(school.id, activity.id),
                        download: true,
                      },
                      {
                        id: 'all-trials',
                        label: t('classPanel.exportAll'),
                        icon: Download,
                        href: activityTrialsUrl(school.id, activity.id, true),
                        download: true,
                      },
                    ]
                  : []),
                'separator',
                {
                  id: 'delete',
                  label: t('classes.delete'),
                  icon: Trash2,
                  onSelect: () => onDialog({ kind: 'delete-activity', activity }),
                },
              ]}
            >
              {t('common.actions')}
            </MenuButton>
          </>
        ) : (
          open &&
          !withoutTeam && (
            <Button
              variant="primary"
              disabled={action.busy}
              data-testid="open-activity"
              onClick={() =>
                void action
                  .run(async () =>
                    navigate(plantPath((await openActivity(school.id, activity.id)).id)),
                  )
                  .then((ok) => !ok && toast.show(t('classes.activity.notOpened')))
              }
            >
              {activity.perTeam ? t('classes.activity.openTeam') : t('classes.activity.openMine')}
            </Button>
          )
        )}
      </div>
    </article>
  );
}
