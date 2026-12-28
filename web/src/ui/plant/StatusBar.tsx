import { Download, Eye, Pause, Play, RotateCcw, UserPlus, Users } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, ConfirmDialog, Mark, MenuButton, type MenuEntry } from '../../design/components';
import { cx } from '../../design/components/cx';
import { Icon } from '../../design/Icon';
import { AlarmPriorityIcon, toAlarmPriority } from '../../design/process';
import { ioMapCsvUrl, logCsvUrl, recordingUrl } from '../../net/api';
import type { PresentPersonInfo } from '../../net/contracts.generated';
import type { PlantView } from '../../net/plantStore';
import { formatNumber } from '../format';
import { ioMapPath } from '../navigation';
import type { MasterInfo } from './masterState';
import { VisitorTimeLeft } from './VisitorTime';

export interface StatusBarProps {
  plantId: string;
  view: PlantView;
  master: MasterInfo;
  /** A planta aceita comandos (WebSocket conectado, estado recebido e a pessoa não só observa). */
  canCommand: boolean;
  /** Mostrar o estado do WebSocket (só quando há problema e já passou o atraso de reconexão). */
  showSocket: boolean;
  /** O pedido de pareamento está sem resposta e o diálogo foi fechado (E02): o botão o reabre. */
  onAnswerPairing?: (() => void) | undefined;
  onPause: () => void;
  onResume: () => void;
  onRestart: () => void;
  /** Compartilhar: só numa planta salva. */
  onShare?: (() => void) | undefined;
}

/**
 * Barra de estado da planta (D49), sempre visível em qualquer aba: estado do mestre em destaque, situação,
 * tempo simulado, alarmes ativos e as ações da planta. O estado do WebSocket do navegador só aparece quando há
 * problema.
 */
export function StatusBar({
  plantId,
  view,
  master,
  canCommand,
  showSocket,
  onAnswerPairing,
  onPause,
  onResume,
  onRestart,
  onShare,
}: StatusBarProps) {
  const { t, i18n } = useTranslation();
  const [confirming, setConfirming] = useState(false);
  const { state, status, alarms } = view;
  const paused = state?.status === 'paused';
  const top = alarms.reduce((p, a) => Math.min(p, a.priority), 3);

  const masterText = {
    none: t('modbus.noMaster'),
    pending: t('plantBar.masterPending', { address: master.address ?? '' }),
    connected: t('modbus.masterConnected'),
    error: t('plantBar.masterErrors'),
  }[master.state];

  const observer = view.welcome?.observer ?? false;
  const trialsLocked = !observer && (view.welcome?.plant.activity?.trialsLocked ?? false);
  const exports: MenuEntry[] = [
    // Com o diagnóstico desligado pelo professor, o ensaio só sai quando a atividade encerra (D90).
    ...(trialsLocked
      ? []
      : [
          {
            id: 'recording',
            label: t('plant.downloadCsv'),
            href: recordingUrl(plantId),
            download: true,
            testId: 'download-csv',
          },
        ]),
    {
      id: 'log-csv',
      label: t('plant.logCsv'),
      href: logCsvUrl(plantId),
      download: true,
      testId: 'log-csv',
    },
    {
      id: 'io-map-csv',
      label: t('plant.ioMapCsv'),
      href: ioMapCsvUrl(plantId),
      download: true,
      testId: 'io-map-csv',
    },
    {
      id: 'io-map-pdf',
      label: t('plant.ioMapPdf'),
      hint: t('common.opensNewTab'),
      href: ioMapPath(plantId),
      target: '_blank',
      testId: 'io-map-pdf',
    },
  ];

  return (
    <div className="plant-status" role="group" aria-label={t('plantBar.statusLabel')}>
      <span
        className={cx('plant-status__socket', !showSocket && 'plant-status__socket--hidden')}
        data-testid="connection-status"
        data-status={status}
        hidden={!showSocket}
      >
        {t(`connection.status.${status}`)}
      </span>

      {view.modbus && (
        <span
          className={cx('plant-status__master', `plant-status__master--${master.state}`)}
          role="status"
          data-state={master.state}
        >
          <span className="plant-status__dot" aria-hidden="true" />
          <span data-testid="master-status">{masterText}</span>
          {master.state === 'connected' && master.address && (
            <span className="plant-status__address"> · {master.address}</span>
          )}
          {master.state === 'pending' && onAnswerPairing && (
            <Button size="sm" variant="primary" onClick={onAnswerPairing}>
              {t('plantBar.answerPairing')}
            </Button>
          )}
        </span>
      )}

      {state && (
        <>
          <span className="plant-status__fact">
            {t('plant.statusLabel')}:{' '}
            <span data-testid="plant-status" data-status={state.status}>
              {paused ? (
                <Mark kind="paused">
                  <Icon icon={Pause} size={16} />
                  {t('plantBar.pausedMark')}
                </Mark>
              ) : (
                <strong>{t(`plant.status.${state.status as 'running'}`)}</strong>
              )}
            </span>
          </span>
          <span className="plant-status__fact">
            {t('plant.simulatedTime')}{' '}
            <strong className="ui-value" data-testid="simulated-time" data-value={state.time}>
              {t('plant.seconds', { value: formatNumber(i18n.language, state.time) })}
            </strong>
            <span
              className="plant-status__run"
              data-testid="run"
              data-value={state.run}
              hidden={state.run === 0}
            >
              {' · '}
              {t('plant.run')}: {state.run}
            </span>
          </span>
          {alarms.length > 0 ? (
            <span className="ui-chip plant-status__alarms" data-testid="alarm-count">
              <AlarmPriorityIcon priority={toAlarmPriority(top)} size={16} label="" />
              {t('plantBar.alarmsActive', { count: alarms.length })}
            </span>
          ) : (
            <span className="plant-status__fact" data-testid="alarm-count">
              {t('plantBar.noAlarms')}
            </span>
          )}

          {view.expiresAt !== null && <VisitorTimeLeft expiresAt={view.expiresAt} />}

          {view.present.length > 1 && <Present people={view.present} />}

          {observer && (
            <span className="ui-chip" data-testid="observing">
              <Icon icon={Eye} size={16} />
              {t('plantBar.observing')}
            </span>
          )}

          <span className="plant-status__actions">
            <Button
              size="sm"
              icon={paused ? Play : Pause}
              disabled={!canCommand}
              data-testid="pause"
              onClick={paused ? onResume : onPause}
            >
              {paused ? t('plant.resume') : t('plant.pause')}
            </Button>
            <Button
              size="sm"
              icon={RotateCcw}
              disabled={!canCommand}
              data-testid="restart"
              onClick={() => setConfirming(true)}
            >
              {t('plant.restart')}
            </Button>
            <MenuButton
              size="sm"
              icon={Download}
              items={exports}
              alignEnd
              data-testid="export-menu"
            >
              {t('plantBar.export')}
            </MenuButton>
            {onShare && (
              <Button size="sm" icon={UserPlus} data-testid="share" onClick={onShare}>
                {t('share.open')}
              </Button>
            )}
          </span>
        </>
      )}

      <ConfirmDialog
        open={confirming}
        title={t('plant.restartTitle')}
        confirmLabel={t('plant.restartYes')}
        onConfirm={() => {
          setConfirming(false);
          onRestart();
        }}
        onCancel={() => setConfirming(false)}
        data-testid="restart-dialog"
      >
        <p>{t('plant.restartConfirm')}</p>
      </ConfirmDialog>
    </div>
  );
}

/** Nomes mostrados na barra; os outros viram uma contagem. */
const shownNames = 3;

/** Quem está com a planta aberta agora: você primeiro, depois os outros, por ordem de chegada. */
function Present({ people }: { people: readonly PresentPersonInfo[] }) {
  const { t, i18n } = useTranslation();
  const names = [...people.filter((p) => p.you), ...people.filter((p) => !p.you)].map((p) =>
    p.you
      ? t('plantBar.presentYou')
      : p.observing
        ? t('plantBar.presentObserver', { name: p.name })
        : (p.name ?? t('plantBar.presentVisitor')),
  );
  const list = new Intl.ListFormat(i18n.language, { type: 'conjunction' });
  const hidden = names.length - shownNames;
  const text = list.format(
    hidden > 0
      ? [...names.slice(0, shownNames), t('plantBar.presentMore', { count: hidden })]
      : names,
  );
  return (
    <span
      className="plant-status__fact plant-status__people"
      data-testid="present"
      data-count={people.length}
      title={list.format(names)}
    >
      <Icon icon={Users} size={16} />
      {t('plantBar.present')}: <strong>{text}</strong>
    </span>
  );
}
