import { House, Pause, RefreshCw, X } from 'lucide-react';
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
import { ModbusAreas } from '../../net/contracts.generated';
import { PlantStore, type PlantStoreOptions } from '../../net/plantStore';
import { AppLink } from '../AppLink';
import { formatNumber, signalLabel, socketErrorText, translateDynamic } from '../format';
import { ConnectionPanel } from './ConnectionPanel';
import { LogPanel } from './LogPanel';
import { masterInfo, useDelayed, useRecentExceptions } from './masterState';
import { MastersPanel } from './MastersPanel';
import { MonitorPanel } from './MonitorPanel';
import { PairingDialog } from './PairingDialog';
import { PlantGone } from './PlantGone';
import { PlantMenu } from './PlantMenu';
import { ProcessTab } from './ProcessTab';
import { SettingsPanel } from './SettingsPanel';
import { transmitters } from './signals';
import { StatusBar } from './StatusBar';
import { TabLauncher } from './TabLauncher';
import { tabIcons, type PlantTabId } from './tabs';
import { usePlantTabs } from './usePlantTabs';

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
  const [store] = useState(() => new PlantStore(plantId, storeOptions));
  const view = useSyncExternalStore(store.subscribe, store.getSnapshot);
  const tabs = usePlantTabs(plantId);
  const [instrument, setInstrument] = useState<string | null>(null);
  const [dismissedPairing, setDismissedPairing] = useState<string | null>(null);
  const [frozenSince, setFrozenSince] = useState<Date | null>(null);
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
  const plantName = welcome
    ? t('plantBar.temporaryName', { scenario: scenarioName })
    : t('plantBar.loadingName');
  const connected = status === 'connected';
  const canCommand = connected && state !== null;
  const paused = state?.status === 'paused';

  const recentExceptions = useRecentExceptions(view.modbus?.exceptionResponses);
  const master = masterInfo(view.modbus, recentExceptions);
  const reconnecting = status === 'reconnecting';
  const reconnectShown = useDelayed(reconnecting, reconnectNoticeDelayMs);
  const showSocket = reconnecting ? reconnectShown : !connected;
  if (reconnecting && frozenSince === null) setFrozenSince(new Date());
  if (!reconnecting && frozenSince !== null) setFrozenSince(null);

  const pending = view.modbus?.pendingRequests[0] ?? null;
  const pairingOpen = pending !== null && connected && dismissedPairing !== pending.id;
  const replaces =
    view.settings?.settings.masterPolicy === 'single' ? (view.modbus?.authorizedMasters ?? []) : [];

  const instruments = welcome
    ? transmitters(welcome).map((o) => ({
        signal: o.name,
        label: signalLabel(t, scenarioId, o.name),
      }))
    : [];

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

  const stripTabs: StripTab[] = tabs.tabs.map((id) => ({
    id,
    label: t(`plant.tabs.${id}`),
    href: `#${id}`,
    icon: tabIcons[id],
    pinned: id === 'process',
  }));

  const gone = status === 'incompatible' || status === 'failed';

  return (
    <div className="plant" data-plant-id={plantId}>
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
                to="/"
                className="plant-tabbar__home"
                aria-label={t('plantBar.leaveHome')}
                title={t('plantBar.leaveHome')}
              >
                <Icon icon={House} />
              </AppLink>
              <PlantMenu
                name={plantName}
                scenarioName={scenarioName}
                port={view.modbus?.port ?? welcome?.plant.modbusPort ?? null}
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
            pending && dismissedPairing === pending.id ? () => setDismissedPairing(null) : undefined
          }
          onPause={() => store.pause()}
          onResume={() => store.resume()}
          onRestart={() => store.restart()}
        />
      </header>

      <main className="plant__main">
        {gone ? (
          <PlantGone status={status} errorCode={view.errorCode} incompatible={view.incompatible} />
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
                      instrument={instrument}
                      onOpenInstrument={openInstrument}
                      onOpenConnection={() => tabs.select('connection')}
                      onShowInMonitor={() => tabs.select('monitor')}
                      onDisturbance={(input, value) => store.setDisturbance(input, value)}
                      onForce={force}
                      onRelease={release}
                    />
                  )}

                  {tabs.active === 'connection' && (
                    <section className="plant-tool" aria-labelledby="tool-connection">
                      <h2 id="tool-connection" className="plant-tool__title">
                        {t('plant.tabs.connection')}
                      </h2>
                      <div className="plant-tool__grid">
                        <ConnectionPanel welcome={welcome} modbus={view.modbus} />
                        <MastersPanel
                          modbus={view.modbus}
                          disabled={!connected}
                          onRevoke={(address) => store.revokeMaster(address)}
                        />
                      </div>
                    </section>
                  )}

                  {tabs.active === 'settings' && view.settings && (
                    <section className="plant-tool" aria-labelledby="tool-settings">
                      <h2 id="tool-settings" className="plant-tool__title">
                        {t('plant.tabs.settings')}
                      </h2>
                      <SettingsPanel
                        welcome={welcome}
                        modbus={view.modbus}
                        settings={view.settings}
                        disabled={!connected}
                        onApply={(changes) => store.updateSettings(changes)}
                      />
                    </section>
                  )}

                  {tabs.active === 'monitor' && (
                    <section className="plant-tool" aria-labelledby="tool-monitor">
                      <h2 id="tool-monitor" className="plant-tool__title">
                        {t('plant.tabs.monitor')}
                      </h2>
                      <MonitorPanel
                        scenarioId={scenarioId}
                        layout={view.monitorLayout}
                        monitor={view.monitor}
                        writes={view.monitorWrites}
                        paused={paused}
                        disabled={!connected}
                        onSubscribe={subscribeMonitor}
                        onForce={(area, signal, value) => store.forceInput(area, signal, value)}
                        onRelease={release}
                      />
                    </section>
                  )}

                  {tabs.active === 'log' && (
                    <section className="plant-tool" aria-labelledby="tool-log">
                      <h2 id="tool-log" className="plant-tool__title">
                        {t('plant.tabs.log')}
                      </h2>
                      <LogPanel scenarioId={scenarioId} log={view.log} />
                    </section>
                  )}
                </>
              )}
            </div>
          </>
        )}
      </main>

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
