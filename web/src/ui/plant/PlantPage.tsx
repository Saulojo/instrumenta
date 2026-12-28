import { ArrowLeftRight, Eye, House, Pause, Plug, RefreshCw, X } from 'lucide-react';
import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Button,
  Notice,
  TabStrip,
  ToastProvider,
  useToast,
  type StripTab,
} from '../../design/components';
import { Icon } from '../../design/Icon';
import { renamePlant } from '../../net/api';
import { LogEventKinds, ModbusAreas } from '../../net/contracts.generated';
import { PlantStore, type PlantStoreOptions } from '../../net/plantStore';
import { useSession } from '../../net/session';
import { PlantNameDialog } from '../account/PlantNameDialog';
import { AppLink } from '../AppLink';
import { activityLivePath, classPath, plantsPath } from '../links';
import { ShareDialog } from '../share/ShareDialog';
import { faultLabel } from '../faults';
import { formatNumber, signalLabel, socketErrorText, translateDynamic } from '../format';
import { logArgument } from '../logText';
import { chartPresets, chartSignals } from './charts';
import { ConnectionTab } from './ConnectionTab';
import { GraphsTab } from './GraphsTab';
import { LogTab } from './LogTab';
import { masterInfo, useDelayed, useRecentExceptions } from './masterState';
import { MonitorTab } from './MonitorTab';
import { PairingDialog } from './PairingDialog';
import { PlantGone } from './PlantGone';
import { PlantMenu } from './PlantMenu';
import { ProcessTab } from './ProcessTab';
import { SettingsTab } from './SettingsTab';
import { transmitters } from './signals';
import { StatusBar } from './StatusBar';
import { TabLauncher } from './TabLauncher';
import { tabIcons, type PlantTabId } from './tabs';
import { useProcessView } from './processView';
import { useFullscreen } from './useFullscreen';
import { usePlantTabs } from './usePlantTabs';
import { VisitorNotice } from './VisitorTime';

export interface PlantPageProps {
  plantId: string;
  /** Opções do cliente (os testes trocam o WebSocket). */
  storeOptions?: PlantStoreOptions;
}

/** Atraso antes de avisar da queda do WebSocket, para não piscar em quedas curtas (E06). */
export const reconnectNoticeDelayMs = 1000;

/**
 * Planta (D49): sem barra global; no lugar dela, a barra de abas (⌂, menu da planta, Processo fixa, abas das
 * ferramentas e +) e a barra de estado, sempre visíveis. Os avisos (pausada, reconectando, erro) valem para
 * qualquer aba.
 */
export function PlantPage(props: PlantPageProps) {
  return (
    <ToastProvider>
      <PlantScreen {...props} />
    </ToastProvider>
  );
}

function PlantScreen({ plantId, storeOptions }: PlantPageProps) {
  const { t, i18n } = useTranslation();
  const toast = useToast();
  const account = useSession()?.account ?? null;
  const [store] = useState(() => new PlantStore(plantId, storeOptions));
  const view = useSyncExternalStore(store.subscribe, store.getSnapshot);
  const tabs = usePlantTabs(plantId);
  const process = useProcessView();
  const [fullscreen, setFullscreen] = useFullscreen();
  const [instrument, setInstrument] = useState<string | null>(null);
  const [dismissedPairing, setDismissedPairing] = useState<string | null>(null);
  const [frozenSince, setFrozenSince] = useState<Date | null>(null);
  /** Sinais mostrados na aba Gráficos; nulo até o welcome (aí, os dos gráficos do cenário). */
  const [chartSelection, setChartSelection] = useState<ReadonlySet<string> | null>(null);
  /** Nome mudado nesta página, até a mudança chegar pelo log. */
  const [newName, setNewName] = useState<string | null>(null);
  const [renaming, setRenaming] = useState(false);
  const [sharing, setSharing] = useState(false);
  /** Porta anterior do aviso já fechado. */
  const [dismissedPort, setDismissedPort] = useState<number | null>(null);
  const subscribeMonitor = useCallback((enabled: boolean) => store.setMonitor(enabled), [store]);
  const release = useCallback(
    (area: string, signal: string) => store.releaseInput(area, signal),
    [store],
  );

  useEffect(() => {
    store.start();
    return () => store.stop();
  }, [store]);

  const { welcome, state, status } = view;
  const scenarioId = welcome?.plant.scenarioId ?? '';
  const scenarioName = translateDynamic(t, `scenarios.names.${scenarioId}`, scenarioId);
  const saved = welcome?.plant.saved ?? false;
  const activity = welcome?.plant.activity ?? null;
  const observer = welcome?.observer ?? false;
  // Outra pessoa pode renomear a planta com esta página aberta: vale o último nome do log da sessão.
  const renamed = view.log.filter((e) => e.kind === LogEventKinds.plantRenamed).at(-1);
  const plantName = !welcome
    ? t('plantBar.loadingName')
    : activity
      ? t('plantBar.activityName', { activity: welcome.plant.name, group: activity.group })
      : saved
        ? ((renamed ? logArgument(renamed, 'name') : newName) ?? welcome.plant.name ?? scenarioName)
        : t('plantBar.temporaryName', { scenario: scenarioName });
  const previousPort = welcome?.previousPort ?? null;
  const connected = status === 'connected';
  // Quem só observa vê tudo e não comanda (D91); o servidor recusa de qualquer modo.
  const canCommand = connected && state !== null && !observer;
  const paused = state?.status === 'paused';

  const recentExceptions = useRecentExceptions(view.modbus?.exceptionResponses);
  const master = masterInfo(view.modbus, recentExceptions);
  const reconnecting = status === 'reconnecting';
  const reconnectShown = useDelayed(reconnecting, reconnectNoticeDelayMs);
  const showSocket = reconnecting ? reconnectShown : !connected;
  if (reconnecting && frozenSince === null) setFrozenSince(new Date());
  if (!reconnecting && frozenSince !== null) setFrozenSince(null);

  const pending = view.modbus?.pendingRequests[0] ?? null;
  const pairingOpen = pending !== null && connected && !observer && dismissedPairing !== pending.id;

  // O pedido precisa do mouse: quem está olhando em volta na cena 3D o recebe de volta.
  useEffect(() => {
    if (pairingOpen && document.pointerLockElement) document.exitPointerLock();
  }, [pairingOpen]);

  // Em tela cheia, a cena ocupa tudo menos a barra de estado, os avisos e os alarmes.
  const immersive =
    fullscreen && tabs.active === 'process' && process.view === '3d' && process.supported;
  const replaces =
    view.settings?.settings.masterPolicy === 'single' ? (view.modbus?.authorizedMasters ?? []) : [];

  const instruments = welcome
    ? transmitters(welcome).map((o) => ({
        signal: o.name,
        label: signalLabel(t, scenarioId, o.name),
      }))
    : [];

  const defaultSelection = (): ReadonlySet<string> => {
    if (!welcome) return new Set();
    const signals = chartSignals(welcome);
    return new Set([
      ...chartPresets(scenarioId, signals).flatMap((p) => p.signals),
      ...signals.filter((s) => s.group === 'discrete' && s.source === 'outputs').map((s) => s.name),
    ]);
  };
  const selected = chartSelection ?? defaultSelection();

  function toggleChartSignal(signal: string) {
    const next = new Set(selected);
    if (next.has(signal)) next.delete(signal);
    else next.add(signal);
    setChartSelection(next);
  }

  function showInChart(signal: string) {
    if (!selected.has(signal)) setChartSelection(new Set([...selected, signal]));
    tabs.select('trends');
  }

  function openInstrument(signal: string | null) {
    setInstrument(signal);
    if (signal !== null) tabs.select('process');
  }

  function force(signal: string, value: number) {
    if (store.forceInput(ModbusAreas.inputRegister, signal, value)) {
      const unit = welcome?.outputs.find((o) => o.name === signal)?.unit ?? '';
      const text = formatNumber(i18n.language, value);
      toast.show(t('hmi.forcedToast', { signal, value: unit ? `${text} ${unit}` : text }));
    }
  }

  const gone = status === 'incompatible' || status === 'failed';

  const leavePath = activity
    ? observer
      ? activityLivePath(activity.classId, activity.activityId)
      : classPath(activity.classId)
    : account
      ? plantsPath
      : '/';
  const leaveLabel = activity
    ? observer
      ? t('plantBar.leavePanel')
      : t('plantBar.leaveClass')
    : account
      ? t('plantBar.leaveMyPlants')
      : t('plantBar.leaveHome');

  const stripTabs: StripTab[] = tabs.tabs.map((id) => ({
    id,
    label: t(`plant.tabs.${id}`),
    href: `#${id}`,
    icon: tabIcons[id],
    pinned: id === 'process',
  }));

  return (
    <div className={immersive ? 'plant plant--immersive' : 'plant'} data-plant-id={plantId}>
      <h1 className="ui-visually-hidden">{plantName}</h1>
      <header className="plant__top">
        <TabStrip
          label={t('plant.tabsLabel')}
          tabs={gone ? [] : stripTabs}
          activeId={tabs.active}
          onSelect={(id) => tabs.select(id as PlantTabId)}
          onClose={(id) => tabs.close(id as PlantTabId)}
          onMove={(id, index) => tabs.move(id as PlantTabId, index)}
          leading={
            <>
              <AppLink
                to={leavePath}
                className="plant-tabbar__home"
                aria-label={leaveLabel}
                title={leaveLabel}
              >
                <Icon icon={House} />
              </AppLink>
              <PlantMenu
                name={plantName}
                scenarioName={scenarioName}
                port={view.modbus?.port ?? welcome?.plant.modbusPort ?? null}
                account={account}
                saved={saved}
                onRename={saved && !activity ? () => setRenaming(true) : undefined}
              />
            </>
          }
          trailing={
            welcome && !gone ? (
              <TabLauncher
                plantId={plantId}
                openTabs={tabs.tabs}
                instruments={instruments}
                onOpenTool={(id) => tabs.select(id)}
                onOpenInstrument={openInstrument}
              />
            ) : undefined
          }
        />
        <StatusBar
          plantId={plantId}
          view={view}
          master={master}
          canCommand={canCommand}
          showSocket={showSocket}
          onAnswerPairing={
            pending && !observer && dismissedPairing === pending.id
              ? () => setDismissedPairing(null)
              : undefined
          }
          onPause={() => store.pause()}
          onResume={() => store.resume()}
          onRestart={() => store.restart()}
          onShare={saved && account && !activity ? () => setSharing(true) : undefined}
        />
      </header>

      <main className="plant__main">
        {gone ? (
          <PlantGone
            plantId={plantId}
            status={status}
            errorCode={view.errorCode}
            incompatible={view.incompatible}
            saved={saved}
            observer={observer}
            classId={activity?.classId}
          />
        ) : (
          <>
            {reconnectShown && frozenSince && (
              <Notice icon={RefreshCw} title={t('connection.status.reconnecting')}>
                {t('notices.frozenSince', {
                  time: new Intl.DateTimeFormat(i18n.language, { timeStyle: 'medium' }).format(
                    frozenSince,
                  ),
                })}
              </Notice>
            )}
            {observer && (
              <Notice
                icon={Eye}
                live="none"
                title={t('hmi.observing.title')}
                data-testid="observer-notice"
              >
                {t('hmi.observing.text')}
                {view.faults.length > 0 && (
                  <>
                    {' '}
                    <strong>
                      {t('hmi.observing.faults', {
                        faults: new Intl.ListFormat(i18n.language).format(
                          view.faults.map((f) => `${f.signal} (${faultLabel(t, f.fault)})`),
                        ),
                      })}
                    </strong>
                  </>
                )}
              </Notice>
            )}
            {view.expiresAt !== null && <VisitorNotice expiresAt={view.expiresAt} />}
            {welcome && previousPort !== null && dismissedPort !== previousPort && (
              <Notice
                icon={Plug}
                title={t('notices.portChanged', {
                  old: previousPort,
                  new: welcome.plant.modbusPort,
                })}
                data-testid="port-changed"
                actions={
                  <Button
                    size="sm"
                    variant="ghost"
                    icon={X}
                    iconOnly
                    onClick={() => setDismissedPort(previousPort)}
                  >
                    {t('notices.dismiss')}
                  </Button>
                }
              >
                {t('notices.portChangedText')}
              </Notice>
            )}
            {view.errorCode && (
              <Notice
                live="alert"
                data-testid="socket-error"
                actions={
                  <Button
                    size="sm"
                    variant="ghost"
                    icon={X}
                    iconOnly
                    onClick={() => store.dismissError()}
                  >
                    {t('notices.dismiss')}
                  </Button>
                }
              >
                {socketErrorText(t, view.errorCode)}
              </Notice>
            )}
            {view.conflicts.length > 0 && (
              <Notice
                icon={ArrowLeftRight}
                title={t('conflicts.title')}
                data-testid="write-conflict"
                actions={
                  tabs.active !== 'monitor' && (
                    <Button size="sm" onClick={() => tabs.select('monitor')}>
                      {t('faceplate.viewInMonitor')}
                    </Button>
                  )
                }
              >
                <ul className="plant-conflicts">
                  {view.conflicts.map((conflict) => (
                    <li key={`${conflict.area}-${conflict.address}`}>
                      <strong>{signalLabel(t, scenarioId, conflict.signal)}</strong>:{' '}
                      {new Intl.ListFormat(i18n.language).format(conflict.writers)}
                    </li>
                  ))}
                </ul>
                {t('conflicts.text')}
              </Notice>
            )}
            {paused && (
              <Notice icon={Pause} data-testid="paused-notice">
                <strong>{t('notices.pausedTitle')}</strong> {t('notices.pausedText')}
              </Notice>
            )}

            <div
              className={
                reconnectShown ? 'plant__content plant__content--frozen' : 'plant__content'
              }
            >
              {!welcome || !state ? (
                <p className="plant__loading" role="status">
                  {t(`connection.status.${status}`)}
                </p>
              ) : (
                <>
                  {tabs.active === 'process' && (
                    <ProcessTab
                      view={{ ...view, welcome, state }}
                      noMaster={master.state === 'none' || master.state === 'pending'}
                      canCommand={canCommand}
                      processView={process.view}
                      onProcessView={process.setView}
                      scene3d={process.supported}
                      fullscreen={fullscreen}
                      onFullscreen={setFullscreen}
                      instrument={instrument}
                      onOpenInstrument={openInstrument}
                      onOpenConnection={() => tabs.select('connection')}
                      onShowInMonitor={() => tabs.select('monitor')}
                      onShowInChart={showInChart}
                      onOpenTrends={() => tabs.select('trends')}
                      onDisturbance={(input, value) => store.setDisturbance(input, value)}
                      onForce={force}
                      onRelease={release}
                    />
                  )}

                  {tabs.active === 'trends' && (
                    <section className="plant-tool" aria-labelledby="tool-trends">
                      <h2 id="tool-trends" className="ui-visually-hidden">
                        {t('plant.tabs.trends')}
                      </h2>
                      <GraphsTab
                        welcome={welcome}
                        history={view.history}
                        historyLength={view.historyLength}
                        selected={selected}
                        onToggle={toggleChartSignal}
                      />
                    </section>
                  )}

                  {tabs.active === 'connection' && (
                    <ConnectionTab
                      welcome={welcome}
                      modbus={view.modbus}
                      settings={view.settings}
                      disabled={!connected || observer}
                      onRevoke={(address) => store.revokeMaster(address)}
                      onOpenSettings={() => tabs.select('settings')}
                      onOpenLog={() => tabs.select('log')}
                    />
                  )}

                  {tabs.active === 'settings' && view.settings && (
                    <section className="plant-tool" aria-labelledby="tool-settings">
                      <h2 id="tool-settings" className="ui-visually-hidden">
                        {t('plant.tabs.settings')}
                      </h2>
                      <SettingsTab
                        welcome={welcome}
                        settings={view.settings}
                        disabled={!connected || observer}
                        onApply={(changes) => store.updateSettings(changes)}
                      />
                    </section>
                  )}

                  {tabs.active === 'monitor' && (
                    <section className="plant-tool" aria-labelledby="tool-monitor">
                      <h2 id="tool-monitor" className="ui-visually-hidden">
                        {t('plant.tabs.monitor')}
                      </h2>
                      <MonitorTab
                        scenarioId={scenarioId}
                        layout={view.monitorLayout}
                        monitor={view.monitor}
                        writes={view.monitorWrites}
                        conflicts={view.conflicts}
                        paused={paused}
                        disabled={!connected || observer}
                        onSubscribe={subscribeMonitor}
                        onForce={(area, signal, value) => store.forceInput(area, signal, value)}
                        onRelease={release}
                        onOpenInstrument={openInstrument}
                        onShowInChart={showInChart}
                        instruments={instruments.map((i) => i.signal)}
                      />
                    </section>
                  )}

                  {tabs.active === 'log' && (
                    <section className="plant-tool" aria-labelledby="tool-log">
                      <h2 id="tool-log" className="ui-visually-hidden">
                        {t('plant.tabs.log')}
                      </h2>
                      <LogTab plantId={plantId} scenarioId={scenarioId} log={view.log} />
                    </section>
                  )}
                </>
              )}
            </div>
          </>
        )}
      </main>

      {renaming && (
        <PlantNameDialog
          title={t('myPlants.renameTitle')}
          initialName={plantName}
          confirmLabel={t('common.save')}
          onSubmit={async (name) => {
            await renamePlant(plantId, name);
            setNewName(name);
          }}
          onClose={() => setRenaming(false)}
        />
      )}

      {sharing && !gone && (
        <ShareDialog
          plantId={plantId}
          plantName={plantName}
          present={view.present.map((p) => p.accountId)}
          onClose={() => setSharing(false)}
        />
      )}

      {pending && pairingOpen && (
        <PairingDialog
          request={pending}
          port={view.modbus?.port ?? welcome?.plant.modbusPort ?? 0}
          replaces={replaces}
          onAccept={() => store.acceptPairing(pending.id)}
          onRefuse={() => store.refusePairing(pending.id)}
          onDismiss={() => setDismissedPairing(pending.id)}
        />
      )}
    </div>
  );
}
