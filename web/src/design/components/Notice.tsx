import type { LucideIcon } from 'lucide-react';
import type { HTMLAttributes, ReactNode } from 'react';
import { Icon } from '../Icon';
import { cx } from './cx';

/**
 * info: informação neutra (borda fina); attention: algo a fazer ou que mudou o comportamento da planta (borda
 * forte em cor de texto, sem cor de alarme); forced e fault: destaques dos estados anormais com cor própria.
 */
export type NoticeTone = 'info' | 'attention' | 'forced' | 'fault';

export interface NoticeProps extends Omit<HTMLAttributes<HTMLDivElement>, 'title'> {
  tone?: NoticeTone | undefined;
  icon?: LucideIcon | undefined;
  title?: ReactNode | undefined;
  /** Botões ou links à direita. */
  actions?: ReactNode | undefined;
  /**
   * Papel ARIA: status (padrão) anuncia sem interromper; alert, para erro que pede ação já; none, para avisos
   * que já estão na página desde o início e não precisam ser anunciados.
   */
  live?: 'status' | 'alert' | 'none' | undefined;
  children?: ReactNode | undefined;
}

export function Notice({
  tone = 'attention',
  icon,
  title,
  actions,
  live = 'status',
  children,
  className,
  ...rest
}: NoticeProps) {
  return (
    <div
      className={cx('ui-notice', tone !== 'attention' && `ui-notice--${tone}`, className)}
      role={live === 'none' ? undefined : live}
      {...rest}
    >
      {icon && <Icon icon={icon} className="ui-notice__icon" />}
      <div className="ui-notice__body">
        {title && <p className="ui-notice__title">{title}</p>}
        {children}
      </div>
      {actions && <div className="ui-notice__actions">{actions}</div>}
    </div>
  );
}
