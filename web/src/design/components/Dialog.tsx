import { X } from 'lucide-react';
import { useEffect, useId, useRef, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from './Button';
import { cx } from './cx';

export interface DialogProps {
  open: boolean;
  /** Chamado ao fechar por Esc, pelo × ou por um botão do rodapé que chame onClose. */
  onClose: () => void;
  title: ReactNode;
  children: ReactNode;
  /** Botões do rodapé, alinhados à direita (o principal por último). */
  footer?: ReactNode | undefined;
  /** Sem o × no cabeçalho (quando a escolha precisa ser feita no rodapé). */
  hideClose?: boolean | undefined;
  className?: string | undefined;
  'data-testid'?: string | undefined;
}

/**
 * Diálogo modal com o elemento <dialog> nativo: o navegador prende o foco dentro dele, deixa o resto da página
 * inerte e fecha com Esc. O foco volta ao elemento que o abriu.
 */
export function Dialog({
  open,
  onClose,
  title,
  children,
  footer,
  hideClose = false,
  className,
  ...rest
}: DialogProps) {
  const { t } = useTranslation();
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const returnFocus = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) {
      return;
    }
    if (open && !dialog.open) {
      returnFocus.current =
        document.activeElement instanceof HTMLElement ? document.activeElement : null;
      dialog.showModal();
      // O showModal foca o primeiro controle; data-autofocus escolhe outro (ex.: Cancelar na confirmação).
      dialog.querySelector<HTMLElement>('[data-autofocus]')?.focus();
    } else if (!open && dialog.open) {
      dialog.close();
      returnFocus.current?.focus();
      returnFocus.current = null;
    }
  }, [open]);

  // Desmontado aberto (ex.: o pedido de pareamento foi respondido em outra aba): o foco também volta.
  useEffect(
    () => () => {
      returnFocus.current?.focus();
    },
    [],
  );

  return (
    <dialog
      ref={ref}
      className={cx('ui-dialog', className)}
      aria-labelledby={titleId}
      data-testid={rest['data-testid']}
      onCancel={(event) => {
        // Esc: quem controla o estado decide fechar.
        event.preventDefault();
        onClose();
      }}
    >
      {open && (
        <div className="ui-dialog__content">
          <div className="ui-dialog__header">
            <h2 id={titleId} className="ui-dialog__title">
              {title}
            </h2>
            {!hideClose && (
              <Button variant="ghost" size="sm" icon={X} iconOnly onClick={onClose}>
                {t('common.close')}
              </Button>
            )}
          </div>
          <div className="ui-dialog__body">{children}</div>
          {footer && <div className="ui-dialog__footer">{footer}</div>}
        </div>
      )}
    </dialog>
  );
}

export interface ConfirmDialogProps {
  open: boolean;
  title: ReactNode;
  children: ReactNode;
  confirmLabel: ReactNode;
  cancelLabel?: ReactNode | undefined;
  onConfirm: () => void;
  onCancel: () => void;
  'data-testid'?: string | undefined;
}

/**
 * Confirmação de ação com consequência grande (ISA-101 K1): reiniciar a planta, retirar um mestre. O foco
 * começa em Cancelar, para Enter não confirmar sem querer.
 */
export function ConfirmDialog({
  open,
  title,
  children,
  confirmLabel,
  cancelLabel,
  onConfirm,
  onCancel,
  ...rest
}: ConfirmDialogProps) {
  const { t } = useTranslation();
  return (
    <Dialog
      open={open}
      onClose={onCancel}
      title={title}
      hideClose
      data-testid={rest['data-testid']}
      footer={
        <>
          <Button data-autofocus onClick={onCancel}>
            {cancelLabel ?? t('common.cancel')}
          </Button>
          <Button variant="primary" onClick={onConfirm}>
            {confirmLabel}
          </Button>
        </>
      }
    >
      {children}
    </Dialog>
  );
}
