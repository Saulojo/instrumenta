import { useTranslation } from 'react-i18next';
import { AlarmPriorityIcon } from '../../design/process';
import type { ActivityLiveCounts } from '../../net/contracts.generated';

/** Plantas rodando agora, com mestre e com alarme (T16, T17). */
export function LiveCounts({ live }: { live: ActivityLiveCounts }) {
  const { t } = useTranslation();
  if (live.running === 0) return <span>{t('classes.noneRunning')}</span>;
  return (
    <span className="class-live" data-testid="live-counts">
      {t('classes.runningNow', { count: live.running })} ·{' '}
      {t('classes.withMaster', { count: live.withMaster })}
      {live.withAlarm > 0 && (
        <strong className="class-live__alarm">
          <AlarmPriorityIcon priority={2} size={16} label="" />
          {t('classes.withAlarm', { count: live.withAlarm })}
        </strong>
      )}
    </span>
  );
}
