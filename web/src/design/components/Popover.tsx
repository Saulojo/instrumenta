import { useEffect, useRef, type ReactNode, type RefObject } from 'react';
import { cx } from './cx';
import { useDismiss } from './useDismiss';

export interface PopoverProps {
  open: boolean;
  onClose: () => void;
  /** Nome acessível do painel (role="dialog", não modal). */
  label: string;
  children: ReactNode;
  alignEnd?: boolean | undefined;
  className?: string | undefined;
  id?: string | undefined;
  /** Elemento âncora (o botão e o popover ficam dentro dele): clicar nele não fecha o popover. */
  anchorRef: RefObject<HTMLElement | null>;
}

/**
 * Painel flutuante não modal (ex.: menu de nova aba, T23). Recebe o foco ao abrir; Esc e clique fora fecham.
 * Quem abre devolve o foco ao botão em onClose.
 */
export function Popover({
  open,
  onClose,
  label,
  children,
  alignEnd = false,
  className,
  id,
  anchorRef,
}: PopoverProps) {
  const ref = useRef<HTMLDivElement>(null);
  useDismiss(anchorRef, open, onClose);

  useEffect(() => {
    if (open) {
      const first = ref.current?.querySelector<HTMLElement>(
        'input, button, a[href], select, textarea, [tabindex]:not([tabindex="-1"])',
      );
      (first ?? ref.current)?.focus();
    }
  }, [open]);

  if (!open) {
    return null;
  }
  return (
    <div
      ref={ref}
      id={id}
      role="dialog"
      aria-label={label}
      tabIndex={-1}
      className={cx('ui-popover', alignEnd && 'ui-popover--end', className)}
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.preventDefault();
          event.stopPropagation();
          onClose();
        }
      }}
    >
      {children}
    </div>
  );
}
