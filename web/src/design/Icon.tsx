import type { LucideIcon } from 'lucide-react';

/** Tamanhos de ícone usados no protótipo (px): 16 em controles pequenos, 18 em menus, 20 no padrão. */
export type IconSize = 16 | 18 | 20;

export interface IconProps {
  /** Ícone do Lucide (ISC, D48), importado pelo nome: `import { House } from 'lucide-react'`. */
  icon: LucideIcon;
  size?: IconSize;
  /**
   * Nome acessível, só para ícone que aparece sozinho e informa algo. Num botão, o nome vai no botão
   * (aria-label), e o ícone fica decorativo.
   */
  label?: string;
  className?: string;
}

/**
 * Ícone de interface com traço de 2 px na cor do texto (currentcolor). Nunca substitui um símbolo de processo
 * da ISA-5.1 (D48): esses são componentes próprios.
 */
export function Icon({ icon: Glyph, size = 20, label, className }: IconProps) {
  return label ? (
    <Glyph size={size} strokeWidth={2} className={className} role="img" aria-label={label} />
  ) : (
    <Glyph size={size} strokeWidth={2} className={className} aria-hidden="true" focusable="false" />
  );
}
