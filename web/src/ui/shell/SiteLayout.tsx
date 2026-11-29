import type { ReactNode } from 'react';
import { GlobalBar } from './GlobalBar';
import { SiteFooter } from './SiteFooter';

/** Páginas fora da planta: barra global, conteúdo e rodapé. */
export function SiteLayout({ path, children }: { path: string; children: ReactNode }) {
  return (
    <div className="site">
      <GlobalBar path={path} />
      <main className="site__main">{children}</main>
      <SiteFooter />
    </div>
  );
}
