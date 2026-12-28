import { CircleStop, Download, Eye, RotateCcw, Wrench, Zap } from 'lucide-react';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Button,
  ConfirmDialog,
  Mark,
  MenuButton,
  Notice,
  SegmentedControl,
  ToastProvider,
  useToast,
} from '../../design/components';
import { cx } from '../../design/components/cx';
import { Icon } from '../../design/Icon';
import { AlarmPriorityIcon, toAlarmPriority, trendPolyline } from '../../design/process';
import { ActivityLive, trendPoints, type ActivityLiveOptions } from '../../net/activityLive';
import {
  activityLiveUrl,
  activityTrialsUrl,
  closeActivity,
  inject,
  restartActivity,
} from '../../net/classes';
import {
  ActivityStatuses,
  LiveStatuses,
  PlantStatuses,
  type ActivityLiveMessage,
  type InjectionRequest,
  type LiveGroup,
  type LiveSignal,
} from '../../net/contracts.generated';
import { RequireAccount } from '../account/RequireAccount';
import { useAction } from '../account/useAction';
import { AppLink } from '../AppLink';
import { faultLabel } from '../faults';
import { apiErrorText, formatNumber, signalLabel } from '../format';
import { activityLivePath, classesPath, classPath } from '../links';
import { plantPath } from '../navigation';
import { useScenarios } from '../scenarios/useScenarios';
import { InjectDialog } from './InjectDialog';
import './classes.css';

const filters = ['all', 'alarm', 'noMaster', 'paused', 'fault', 'closed'] as const;
type Filter = (typeof filters)[number];

const isRunning = (group: LiveGroup) =>
  group.status !== LiveStatuses.notOpened && group.status !== PlantStatuses.hibernated;

/** Se o grupo entra em cada filtro do painel. */
export function matches(filter: Filter, group: LiveGroup): boolean {
  switch (filter) {
    case 'all':
      return true;
    case 'alarm':
      return group.alarms.length > 0;
    case 'noMaster':
      return isRunning(group) && group.masters.length === 0;
    case 'paused':
      return group.status === PlantStatuses.paused;
    case 'fault':
      return group.faults.length > 0;
    case 'closed':
      return !isRunning(group);
  }
}

/** Anormais primeiro: alarme (pela prioridade), parada por erro, falha, pausada, sem mestre; as fechadas por último. */
export function severity(group: LiveGroup): number {
  if (!isRunning(group)) return 9;
  if (group.alarms[0]) return group.alarms[0].priority;
  if (group.status === PlantStatuses.faulted) return 4;
  if (group.faults.length > 0) return 5;
  if (group.status === PlantStatuses.paused) return 6;
  if (group.masters.length === 0) return 7;
  return 8;
}

/** Painel do professor (T18): a turma inteira ao vivo, com as falhas e os distúrbios que ele injeta (T19). */
export function ActivityLivePage({
  classId,
  activityId,
  options,
}: {
  classId: string;
  activityId: string;
  /** Opções do cliente (os testes trocam o WebSocket). */
  options?: ActivityLiveOptions;
}) {
  return (
    <RequireAccount path={activityLivePath(classId, activityId)}>
      {() => (
        <ToastProvider>
          <LiveScreen classId={classId} activityId={activityId} options={options} />
        </ToastProvider>
      )}
    </RequireAccount>
  );
}

function LiveScreen({
  classId,
  activityId,
  options,
}: {
  classId: string;
  activityId: string;
  options: ActivityLiveOptions | undefined;
}) {
  const { t, i18n } = useTranslation();
  const toast = useToast();
  const [live] = useState(() => new ActivityLive(activityLiveUrl(classId, activityId), options));
  const view = useSyncExternalStore(live.subscribe, live.getSnapshot);
  const catalog = useScenarios();
  const [filter, setFilter] = useState<Filter>('all');
  /** Diálogo de injeção: um grupo ou todos. */
  const [injecting, setInjecting] = useState<{ target: LiveGroup | null } | null>(null);
  const [confirming, setConfirming] = useState<'close' | 'restart' | null>(null);
  const action = useAction();

  useEffect(() => {
    live.start();
    return () => live.stop();
  }, [live]);

  const { message, status } = view;
  const scenario =
    catalog.kind === 'ok' ? catalog.scenarios.find((s) => s.id === message?.scenarioId) : undefined;

  if (status === 'incompatible') {
    return (
      <div className="page">
        <Notice
          live="alert"
          title={t('notices.updatedTitle')}
          actions={<Button onClick={() => window.location.reload()}>{t('notices.reload')}</Button>}
        />
      </div>
    );
  }
  if (!message) {
    return (
      <div className="page">
        <p role="status">{t('classPanel.connecting')}</p>
        <AppLink to={classPath(classId)} className="class-link">
          {t('classes.backToClass')}
        </AppLink>
      </div>
    );
  }

  const groups = message.groups;
  const running = groups.filter(isRunning).length;
  const closed = message.status === ActivityStatuses.closed;
  const count = (f: Filter) => groups.filter((g) => matches(f, g)).length;
  const shown = groups
    .filter((g) => matches(filter, g))
    .map((group, index) => ({ group, index }))
    .sort((a, b) => severity(a.group) - severity(b.group) || a.index - b.index)
    .map((x) => x.group);

  async function send(request: InjectionRequest) {
    const result = await inject(classId, activityId, request);
    toast.show(
      [
        t('inject.applied', { count: result.applied }),
        result.waiting > 0 ? t('inject.waiting', { count: result.waiting }) : '',
      ]
        .join(' ')
        .trim(),
    );
  }

  const removal = (plantId: string | null, signal: string | null): InjectionRequest => ({
    plantId,
    signal,
    fault: null,
    durationSeconds: null,
    announced: false,
    input: null,
    value: null,
  });

  return (
    <div className="page class-panel" data-testid="class-panel" data-connection={status}>
      <nav aria-label={t('common.breadcrumb')} className="class-row">
        <AppLink to={classesPath} className="class-link">
          {t('classes.heading')}
        </AppLink>
        <span aria-hidden="true">›</span>
        <AppLink to={classPath(classId)} className="class-link">
          {message.className}
        </AppLink>
      </nav>
      <header className="page__header class-header">
        <div>
          <h1 className="page__title">
            {t('classPanel.title', { activity: message.activityName })}
          </h1>
          <p className="class-muted" data-testid="panel-summary">
            {[
              t('classPanel.plants', { count: groups.length }),
              t('classPanel.running', { count: running }),
              t('classes.withMaster', { count: groups.filter((g) => g.masters.length > 0).length }),
              t('classes.withAlarm', { count: count('alarm') }),
              closed
                ? t('classPanel.closed')
                : message.closesUtc &&
                  t('classes.activity.until', {
                    date: new Intl.DateTimeFormat(i18n.language, {
                      dateStyle: 'short',
                      timeStyle: 'short',
                    }).format(new Date(message.closesUtc)),
                  }),
            ]
              .filter(Boolean)
              .join(' · ')}
          </p>
        </div>
        <div className="class-row class-row--end">
          <Button
            icon={Zap}
            disabled={!scenario || closed || groups.length === 0}
            data-testid="inject-all"
            onClick={() => setInjecting({ target: null })}
          >
            {t('classPanel.injectAll')}
          </Button>
          {groups.some((g) => g.faults.length > 0) && (
            <Button
              icon={Wrench}
              disabled={action.busy}
              data-testid="remove-all-faults"
              onClick={() => void action.run(() => send(removal(null, null)))}
            >
              {t('classPanel.removeAllFaults')}
            </Button>
          )}
          <MenuButton
            icon={Download}
            alignEnd
            data-testid="export-trials"
            items={[
              {
                id: 'last',
                label: t('classPanel.exportLast'),
                href: activityTrialsUrl(classId, activityId),
                download: true,
                testId: 'export-last',
              },
              {
                id: 'all',
                label: t('classPanel.exportAll'),
                href: activityTrialsUrl(classId, activityId, true),
                download: true,
              },
            ]}
          >
            {t('classPanel.export')}
          </MenuButton>
          <MenuButton
            alignEnd
            menuLabel={t('classPanel.menu')}
            items={[
              {
                id: 'restart',
                label: t('classPanel.restart'),
                icon: RotateCcw,
                onSelect: () => setConfirming('restart'),
              },
              {
                id: 'close',
                label: t('classPanel.close'),
                icon: CircleStop,
                disabled: closed,
                onSelect: () => setConfirming('close'),
              },
            ]}
          >
            {t('common.actions')}
          </MenuButton>
        </div>
      </header>

      {status !== 'connected' && (
        <Notice live="status">{t('connection.status.reconnecting')}</Notice>
      )}
      {action.error && <Notice live="alert">{apiErrorText(t, action.error)}</Notice>}

      <div className="class-row">
        <SegmentedControl
          label={t('myPlants.filtersLabel')}
          value={filter}
          options={filters.map((f) => ({
            value: f,
            label: t(`classPanel.filters.${f}`, { count: count(f) }),
            testId: `panel-filter-${f}`,
          }))}
          onChange={setFilter}
        />
        <span className="class-muted">{t('classPanel.order')}</span>
      </div>

      {groups.length === 0 ? (
        <p>{message.perTeam ? t('classPanel.noTeams') : t('classes.noStudents')}</p>
      ) : shown.length === 0 ? (
        <p>{t('classPanel.noneInFilter')}</p>
      ) : (
        <ul className="class-tiles">
          {shown.map((group) => (
            <li key={group.key}>
              <Tile
                message={message}
                group={group}
                trends={view.trends.get(group.key) ?? []}
                canInject={Boolean(scenario) && !closed && !action.busy}
                onInject={() => setInjecting({ target: group })}
                onRemove={(signal) => void action.run(() => send(removal(group.plantId, signal)))}
              />
            </li>
          ))}
        </ul>
      )}

      {injecting && scenario && (
        <InjectDialog
          scenario={scenario}
          target={injecting.target}
          groups={groups.length}
          running={running}
          onSubmit={send}
          onClose={() => setInjecting(null)}
        />
      )}
      {confirming && (
        <ConfirmDialog
          open
          title={t(`classPanel.${confirming}Title`)}
          confirmLabel={t(`classPanel.${confirming}Yes`)}
          onCancel={() => setConfirming(null)}
          onConfirm={() => {
            const change = confirming === 'close' ? closeActivity : restartActivity;
            setConfirming(null);
            void action.run(() => change(classId, activityId));
          }}
          data-testid="panel-confirm"
        >
          <p>{t(`classPanel.${confirming}Text`)}</p>
        </ConfirmDialog>
      )}
    </div>
  );
}

/** Cartão de um aluno ou de uma equipe: só o anormal se destaca (ISA-101). */
function Tile({
  message,
  group,
  trends,
  canInject,
  onInject,
  onRemove,
}: {
  message: ActivityLiveMessage;
  group: LiveGroup;
  trends: readonly (readonly number[])[];
  canInject: boolean;
  onInject: () => void;
  onRemove: (signal: string) => void;
}) {
  const { t } = useTranslation();
  const running = isRunning(group);
  const alarm = group.alarms[0];
  return (
    <article
      className={cx(
        'class-tile',
        !running && 'class-tile--closed',
        running && severity(group) < 8 && 'class-tile--abnormal',
      )}
      aria-label={group.name}
      data-testid="panel-tile"
      data-group={group.name}
      data-status={group.status}
    >
      <div className="class-tile__header">
        <strong className="class-tile__name">{group.name}</strong>
        {group.status === PlantStatuses.paused && (
          <Mark kind="paused">{t('plantBar.pausedMark')}</Mark>
        )}
        {group.status === PlantStatuses.faulted && (
          <Mark kind="exception">{t('plant.status.faulted')}</Mark>
        )}
      </div>
      {group.members.length > 0 && <span className="class-muted">{group.members.join(', ')}</span>}
      <span className="class-muted">
        {group.status === LiveStatuses.notOpened
          ? t('classPanel.tile.notOpened')
          : group.status === PlantStatuses.hibernated
            ? t('classPanel.tile.hibernated')
            : group.masters.length > 0
              ? t('classPanel.tile.master', { address: group.masters.join(', ') })
              : t('modbus.noMaster')}
      </span>
      {alarm && (
        <span className="class-tile__flag" data-testid="tile-alarm" data-alarm={alarm.signal}>
          <AlarmPriorityIcon priority={toAlarmPriority(alarm.priority)} size={18} />
          {signalLabel(t, message.scenarioId, alarm.signal)}
          {group.alarms.length > 1 && ` +${group.alarms.length - 1}`}
        </span>
      )}
      {group.faults.map((fault) => (
        <span key={fault.signal} className="class-tile__flag" data-testid="tile-fault">
          <Mark kind="fault">
            {t('classPanel.tile.fault', { tag: fault.signal, fault: faultLabel(t, fault.fault) })}
          </Mark>
          <Button size="sm" disabled={!canInject} onClick={() => onRemove(fault.signal)}>
            {t('classPanel.tile.removeFault')}
          </Button>
        </span>
      ))}
      {group.waiting > 0 && (
        <span data-testid="tile-waiting">
          {t('classPanel.tile.waiting', { count: group.waiting })}
        </span>
      )}
      {running && (
        <div className="class-tile__values">
          {message.signals.map((signal, i) => (
            <Measurement
              key={signal.name}
              signal={signal}
              value={group.values[i] ?? 0}
              trend={trends[i] ?? []}
            />
          ))}
        </div>
      )}
      <div className="class-row class-tile__actions">
        {running && group.plantId && (
          <AppLink
            to={plantPath(group.plantId)}
            className="ui-button ui-button--sm"
            aria-label={t('classPanel.tile.observeName', { name: group.name })}
          >
            <Icon icon={Eye} size={16} />
            {t('classPanel.tile.observe')}
          </AppLink>
        )}
        {group.plantId && (
          <Button
            size="sm"
            icon={Zap}
            disabled={!canInject}
            aria-label={t('classPanel.tile.injectName', { name: group.name })}
            onClick={onInject}
          >
            {t('classPanel.tile.inject')}
          </Button>
        )}
      </div>
    </article>
  );
}

const sparkHeight = 100;

/** Uma medição do cartão, com a tendência curta em % da faixa (só escala do desenho, D01). */
function Measurement({
  signal,
  value,
  trend,
}: {
  signal: LiveSignal;
  value: number;
  trend: readonly number[];
}) {
  const { i18n } = useTranslation();
  const span = signal.urv - signal.lrv || 1;
  const first = trendPoints - trend.length;
  return (
    <div>
      <span className="class-muted">{signal.name}</span>{' '}
      <strong className="ui-value" data-testid={`tile-value-${signal.name}`} data-value={value}>
        {formatNumber(i18n.language, value)} {signal.unit}
      </strong>
      <svg
        className="class-spark"
        viewBox={`0 0 1000 ${sparkHeight}`}
        preserveAspectRatio="none"
        aria-hidden="true"
      >
        <polyline
          points={trendPolyline(
            trend.map((v, i) => [first + i, ((v - signal.lrv) / span) * 100] as const),
            0,
            trendPoints - 1,
            sparkHeight,
          )}
        />
      </svg>
    </div>
  );
}
