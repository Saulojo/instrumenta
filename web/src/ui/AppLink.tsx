import type { AnchorHTMLAttributes, ReactNode } from 'react';
import { navigate } from './navigation';

export interface AppLinkProps extends Omit<AnchorHTMLAttributes<HTMLAnchorElement>, 'href'> {
  to: string;
  children: ReactNode;
}

/**
 * Link interno: troca a página sem recarregar (navigation.ts). Com Ctrl, Shift, Cmd, Alt ou outro botão do
 * mouse, o navegador faz o de sempre (nova aba ou janela).
 */
export function AppLink({ to, children, onClick, ...rest }: AppLinkProps) {
  return (
    <a
      href={to}
      onClick={(event) => {
        onClick?.(event);
        if (
          event.defaultPrevented ||
          event.button !== 0 ||
          event.ctrlKey ||
          event.metaKey ||
          event.shiftKey ||
          event.altKey
        ) {
          return;
        }
        event.preventDefault();
        navigate(to);
      }}
      {...rest}
    >
      {children}
    </a>
  );
}
