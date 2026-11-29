import type { LucideIcon } from 'lucide-react';
import type { AnchorHTMLAttributes, ButtonHTMLAttributes, ReactNode, Ref } from 'react';
import { Icon } from '../Icon';
import { cx } from './cx';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost';
export type ButtonSize = 'sm' | 'md' | 'lg';

interface CommonProps {
  /** Principal: uma ação por tela; secundário (padrão): o resto; fantasma: ações discretas em barras. */
  variant?: ButtonVariant | undefined;
  size?: ButtonSize | undefined;
  /** Ícone antes do texto (Lucide). */
  icon?: LucideIcon | undefined;
  /**
   * Só o ícone, sem texto visível: o texto em `children` vira o nome acessível (aria-label) e a dica (title).
   * Ícone sozinho só nos botões de aba e no ⌂ (guia de identidade); nos outros casos, mostre o texto.
   */
  iconOnly?: boolean | undefined;
  children: ReactNode;
}

function classes(variant: ButtonVariant, size: ButtonSize, iconOnly: boolean, extra?: string) {
  return cx(
    'ui-button',
    variant !== 'secondary' && `ui-button--${variant}`,
    size !== 'md' && `ui-button--${size}`,
    iconOnly && 'ui-button--icon-only',
    extra,
  );
}

function content(
  icon: LucideIcon | undefined,
  iconOnly: boolean,
  size: ButtonSize,
  children: ReactNode,
) {
  const iconSize = size === 'sm' ? 16 : 20;
  return (
    <>
      {icon && <Icon icon={icon} size={iconSize} />}
      {!iconOnly && children}
    </>
  );
}

export type ButtonProps = CommonProps &
  Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'> & { ref?: Ref<HTMLButtonElement> };

/** Botão do sistema de design. `type="button"` por padrão (não envia formulário sem querer). */
export function Button({
  variant = 'secondary',
  size = 'md',
  icon,
  iconOnly = false,
  children,
  className,
  type = 'button',
  ...rest
}: ButtonProps) {
  const label = iconOnly && typeof children === 'string' ? children : undefined;
  return (
    <button
      type={type}
      className={classes(variant, size, iconOnly, className)}
      aria-label={label}
      title={label}
      {...rest}
    >
      {content(icon, iconOnly, size, children)}
    </button>
  );
}

export type ButtonLinkProps = CommonProps &
  Omit<AnchorHTMLAttributes<HTMLAnchorElement>, 'children'> & { ref?: Ref<HTMLAnchorElement> };

/** Link com aparência de botão (baixar arquivo, abrir página). */
export function ButtonLink({
  variant = 'secondary',
  size = 'md',
  icon,
  iconOnly = false,
  children,
  className,
  ...rest
}: ButtonLinkProps) {
  const label = iconOnly && typeof children === 'string' ? children : undefined;
  return (
    <a
      className={classes(variant, size, iconOnly, className)}
      aria-label={label}
      title={label}
      {...rest}
    >
      {content(icon, iconOnly, size, children)}
    </a>
  );
}
