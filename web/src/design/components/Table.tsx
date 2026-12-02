import type { ReactNode, TableHTMLAttributes } from 'react';
import { cx } from './cx';

export interface TableProps extends TableHTMLAttributes<HTMLTableElement> {
  /** Título da tabela (caption); `captionHidden` o deixa só para leitores de tela. */
  caption?: ReactNode | undefined;
  captionHidden?: boolean | undefined;
  children: ReactNode;
}

/**
 * Tabela com rolagem horizontal em telas estreitas. Classes auxiliares para as células: ui-table__num (número
 * à direita, mono), ui-table__mono (endereço, tag); para as linhas: ui-table__group (título de grupo),
 * ui-table__row--recent (escrita recente) e ui-table__row--forced (valor forçado).
 */
export function Table({
  caption,
  captionHidden = false,
  children,
  className,
  ...rest
}: TableProps) {
  return (
    <div className="ui-table-wrap">
      <table className={cx('ui-table', className)} {...rest}>
        {caption && (
          <caption className={captionHidden ? 'ui-visually-hidden' : undefined}>{caption}</caption>
        )}
        {children}
      </table>
    </div>
  );
}
