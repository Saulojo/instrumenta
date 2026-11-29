import type { ReactNode } from 'react';
import type { ThemeName } from '../src/design/tokens';

/** Uma seção do catálogo: renderizada uma vez em cada tema, cada cópia com o próprio estado. */
export interface SectionSpec {
  id: string;
  title: string;
  description: string;
  render: (theme: ThemeName) => ReactNode;
}
