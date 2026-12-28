import { Download } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, ButtonLink, Dialog, Notice, Table } from '../../design/components';
import { errorCode, fetchTrials, trialUrl } from '../../net/api';
import { ApiErrorCodes, type TrialSummary } from '../../net/contracts.generated';
import { apiErrorText, formatNumber } from '../format';

/** Ensaios que o servidor guarda por planta (Plants:TrialsPerPlant). */
const trialsPerPlant = 20;

/** Histórico de ensaios de uma planta salva, com o CSV de cada um. */
export function TrialsDialog({
  plantId,
  name,
  locked = false,
  onClose,
}: {
  plantId: string;
  name: string;
  /** Os ensaios só saem quando a atividade encerrar (D90). */
  locked?: boolean | undefined;
  onClose: () => void;
}) {
  const { t, i18n } = useTranslation();
  const [trials, setTrials] = useState<TrialSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    fetchTrials(plantId, controller.signal).then(setTrials, (reason: unknown) => {
      if (!controller.signal.aborted) setError(errorCode(reason));
    });
    return () => controller.abort();
  }, [plantId]);

  const date = new Intl.DateTimeFormat(i18n.language, { dateStyle: 'short', timeStyle: 'short' });
  const seconds = (value: number) =>
    t('plant.seconds', { value: formatNumber(i18n.language, value) });
  return (
    <Dialog
      open
      onClose={onClose}
      title={t('myPlants.trialsTitle', { name })}
      className="trials"
      data-testid="trials-dialog"
      footer={<Button onClick={onClose}>{t('common.close')}</Button>}
    >
      {error && <Notice live="alert">{apiErrorText(t, error)}</Notice>}
      {locked && <Notice live="none">{apiErrorText(t, ApiErrorCodes.trialsLocked)}</Notice>}
      {!error && !trials && <p role="status">{t('common.loading')}</p>}
      {trials?.length === 0 && <p>{t('myPlants.trialsEmpty')}</p>}
      {trials && trials.length > 0 && (
        <Table caption={t('myPlants.trialsTitle', { name })} captionHidden>
          <thead>
            <tr>
              <th scope="col">{t('myPlants.trialColumns.started')}</th>
              <th scope="col">{t('myPlants.trialColumns.from')}</th>
              <th scope="col">{t('myPlants.trialColumns.duration')}</th>
              <th scope="col">{t('myPlants.trialColumns.size')}</th>
              <th scope="col">{t('myPlants.trialColumns.file')}</th>
            </tr>
          </thead>
          <tbody>
            {trials.map((trial) => (
              <tr key={trial.id} data-testid="trial">
                <th scope="row">{date.format(new Date(trial.startedUtc))}</th>
                <td className="ui-table__num">{seconds(trial.startSeconds)}</td>
                <td className="ui-table__num">
                  {trial.endedUtc ? seconds(trial.durationSeconds) : t('myPlants.recording')}
                </td>
                <td className="ui-table__num">
                  {t('myPlants.kilobytes', {
                    value: new Intl.NumberFormat(i18n.language).format(
                      Math.ceil(trial.sizeBytes / 1000),
                    ),
                  })}
                </td>
                <td>
                  {!locked && (
                    <ButtonLink
                      size="sm"
                      icon={Download}
                      href={trialUrl(plantId, trial.id)}
                      download
                    >
                      {t('myPlants.download')}
                    </ButtonLink>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
      <p className="ui-field__hint">{t('myPlants.trialsHint', { count: trialsPerPlant })}</p>
    </Dialog>
  );
}
