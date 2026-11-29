import type { LucideIcon } from 'lucide-react';
import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { Icon } from '../Icon';
import { Button, type ButtonSize, type ButtonVariant } from './Button';
import { cx } from './cx';
import { useDismiss } from './useDismiss';

export interface MenuAction {
  id: string;
  label: ReactNode;
  icon?: LucideIcon | undefined;
  /** Texto curto à direita (ex.: "CSV"). */
  hint?: ReactNode | undefined;
  disabled?: boolean | undefined;
  onSelect?: (() => void) | undefined;
  /** Item que é link (abrir página, baixar arquivo). */
  href?: string | undefined;
  download?: boolean | string | undefined;
  target?: string | undefined;
  testId?: string | undefined;
  /**
   * Item de escolha única (ex.: o tema): vira menuitemradio, com aria-checked. Quem chama mostra a marca
   * (ícone de visto) no escolhido.
   */
  checked?: boolean | undefined;
}

/** Itens que recebem o foco pelas setas. */
const itemSelector =
  '[role="menuitem"]:not([aria-disabled="true"]), [role="menuitemradio"]:not([aria-disabled="true"])';

export type MenuEntry = MenuAction | 'separator';

export interface MenuProps {
  /** Nome acessível do menu. */
  label: string;
  items: readonly MenuEntry[];
  /** Fechar o menu: reason "select" depois de escolher, "escape" ou "tab" pelo teclado. */
  onClose: (reason: 'select' | 'escape' | 'tab') => void;
  className?: string | undefined;
  /** Focar o primeiro item ao abrir (padrão). O catálogo desliga, para mostrar menus abertos sem roubar o foco. */
  autoFocus?: boolean | undefined;
}

/**
 * Lista de ações (role="menu") com o teclado da WAI-ARIA: setas, Home e End movem; Enter ou espaço escolhe;
 * Esc fecha. Recebe o foco ao abrir.
 */
export function Menu({ label, items, onClose, className, autoFocus = true }: MenuProps) {
  const ref = useRef<HTMLUListElement>(null);

  useEffect(() => {
    if (!autoFocus) {
      return;
    }
    ref.current?.querySelector<HTMLElement>(itemSelector)?.focus();
  }, [autoFocus]);

  function onKeyDown(event: KeyboardEvent<HTMLUListElement>) {
    const enabled = [...(ref.current?.querySelectorAll<HTMLElement>(itemSelector) ?? [])];
    const index = enabled.indexOf(document.activeElement as HTMLElement);
    const focusAt = (i: number) => enabled[(i + enabled.length) % enabled.length]?.focus();
    switch (event.key) {
      case 'ArrowDown':
        event.preventDefault();
        focusAt(index + 1);
        break;
      case 'ArrowUp':
        event.preventDefault();
        focusAt(index - 1);
        break;
      case 'Home':
        event.preventDefault();
        focusAt(0);
        break;
      case 'End':
        event.preventDefault();
        focusAt(-1);
        break;
      case 'Escape':
        event.preventDefault();
        event.stopPropagation();
        onClose('escape');
        break;
      case 'Tab':
        onClose('tab');
        break;
    }
  }

  return (
    <ul
      ref={ref}
      role="menu"
      aria-label={label}
      className={cx('ui-menu', className)}
      onKeyDown={onKeyDown}
    >
      {items.map((item, index) =>
        item === 'separator' ? (
          <li key={`separator-${index}`} role="separator" className="ui-menu__separator" />
        ) : (
          <li key={item.id} role="none">
            <MenuItemView item={item} onDone={() => onClose('select')} />
          </li>
        ),
      )}
    </ul>
  );
}

function MenuItemView({ item, onDone }: { item: MenuAction; onDone: () => void }) {
  const body = (
    <>
      {item.icon ? (
        <Icon icon={item.icon} size={18} />
      ) : (
        item.checked !== undefined && <span className="ui-menu__icon-slot" aria-hidden="true" />
      )}
      <span>{item.label}</span>
      {item.hint && <span className="ui-menu__item-hint">{item.hint}</span>}
    </>
  );
  const common = {
    role: item.checked === undefined ? 'menuitem' : 'menuitemradio',
    'aria-checked': item.checked,
    className: 'ui-menu__item',
    tabIndex: -1,
    'aria-disabled': item.disabled || undefined,
    'data-testid': item.testId,
  } as const;

  if (item.href && !item.disabled) {
    return (
      <a
        {...common}
        href={item.href}
        download={item.download}
        target={item.target}
        rel={item.target === '_blank' ? 'noopener' : undefined}
        onClick={() => {
          item.onSelect?.();
          onDone();
        }}
      >
        {body}
      </a>
    );
  }
  return (
    <button
      {...common}
      type="button"
      onClick={() => {
        if (!item.disabled) {
          item.onSelect?.();
          onDone();
        }
      }}
    >
      {body}
    </button>
  );
}

export interface MenuButtonProps {
  /** Texto do botão (ou o nome acessível, com iconOnly). */
  children: ReactNode;
  /** Nome acessível do menu; o padrão é o texto do botão. */
  menuLabel?: string | undefined;
  items: readonly MenuEntry[];
  icon?: LucideIcon | undefined;
  iconOnly?: boolean | undefined;
  variant?: ButtonVariant | undefined;
  size?: ButtonSize | undefined;
  /** Alinhar o menu à borda direita do botão. */
  alignEnd?: boolean | undefined;
  disabled?: boolean | undefined;
  className?: string | undefined;
  'data-testid'?: string | undefined;
}

/** Botão que abre um menu de ações (aria-haspopup="menu"). */
export function MenuButton({
  children,
  menuLabel,
  items,
  icon,
  iconOnly,
  variant,
  size,
  alignEnd = false,
  disabled,
  className,
  ...rest
}: MenuButtonProps) {
  const [open, setOpen] = useState(false);
  const anchor = useRef<HTMLSpanElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const menuId = useId();
  useDismiss(anchor, open, () => setOpen(false));

  return (
    <span ref={anchor} className={cx('ui-popover-anchor', className)}>
      <Button
        ref={button}
        variant={variant}
        size={size}
        icon={icon}
        iconOnly={iconOnly}
        disabled={disabled}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        data-testid={rest['data-testid']}
        onClick={() => setOpen((value) => !value)}
        onKeyDown={(event) => {
          if (event.key === 'ArrowDown' && !open) {
            event.preventDefault();
            setOpen(true);
          }
        }}
      >
        {children}
      </Button>
      {open && (
        <div id={menuId} className={cx('ui-popover', alignEnd && 'ui-popover--end')}>
          <Menu
            label={menuLabel ?? (typeof children === 'string' ? children : '')}
            items={items}
            onClose={(reason) => {
              setOpen(false);
              if (reason !== 'tab') {
                button.current?.focus();
              }
            }}
          />
        </div>
      )}
    </span>
  );
}
