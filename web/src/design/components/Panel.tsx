import type { LucideIcon } from 'lucide-react';
import { useId, type HTMLAttributes, type ReactNode } from 'react';
import { Icon } from '../Icon';
import { cx } from './cx';

export interface PanelProps extends Omit<HTMLAttributes<HTMLElement>, 'title'> {
  title?: ReactNode | undefined;
  /** Nível do título (padrão 3: painéis ficam dentro de uma página com h1 e h2). */
  headingLevel?: 2 | 3 | 4 | undefined;
  /** Botões à direita do título. */
  actions?: ReactNode | undefined;
  children: ReactNode;
}

/** Painel: superfície com borda decorativa e título opcional (seção nomeada pelo título). */
export function Panel({
  title,
  headingLevel = 3,
  actions,
  children,
  className,
  ...rest
}: PanelProps) {
  const headingId = useId();
  const Heading = `h${headingLevel}` as const;
  return (
    <section
      className={cx('ui-panel', className)}
      aria-labelledby={title ? headingId : undefined}
      {...rest}
    >
      {(title || actions) && (
        <div className="ui-panel__header">
          {title && (
            <Heading id={headingId} className="ui-panel__title">
              {title}
            </Heading>
          )}
          {actions && <div className="ui-panel__actions">{actions}</div>}
        </div>
      )}
      {children}
    </section>
  );
}

/** Rótulo de seção em caixa alta (font-size-xs, espaçado). */
export function SectionLabel({ children, className }: { children: ReactNode; className?: string }) {
  return <p className={cx('ui-section-label', className)}>{children}</p>;
}

export interface ChipProps extends HTMLAttributes<HTMLSpanElement> {
  selected?: boolean | undefined;
  icon?: LucideIcon | undefined;
}

/** Etiqueta neutra (ex.: "padrão", "aberta"); selecionada, em acento. Não indica estado do processo. */
export function Chip({ selected = false, icon, children, className, ...rest }: ChipProps) {
  return (
    <span className={cx('ui-chip', selected && 'ui-chip--selected', className)} {...rest}>
      {icon && <Icon icon={icon} size={16} />}
      {children}
    </span>
  );
}

export type MarkKind = 'forced' | 'fault' | 'paused' | 'exception';

export interface MarkProps extends HTMLAttributes<HTMLSpanElement> {
  kind: MarkKind;
  /** O texto da marca (ex.: "FORÇADO"), vindo dos arquivos de idioma. */
  children: ReactNode;
}

/**
 * Marca de estado anormal (ISA-101, identidade visual): forçado em magenta, falha em ciano-escuro, pausada e
 * exceção Modbus em borda forte sem cor própria. O texto sempre acompanha a cor.
 */
export function Mark({ kind, children, className, ...rest }: MarkProps) {
  return (
    <span className={cx('ui-mark', `ui-mark--${kind}`, className)} data-mark={kind} {...rest}>
      {children}
    </span>
  );
}
