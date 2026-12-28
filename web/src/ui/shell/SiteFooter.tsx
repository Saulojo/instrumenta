import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { fetchHealth, type HealthResponse } from '../../net/health';
import { AppLink } from '../AppLink';
import { aboutPath, docsPath, repoUrl } from '../links';

type HealthState = { kind: 'loading' } | { kind: 'ok'; health: HealthResponse } | { kind: 'error' };

export interface SiteFooterProps {
  /** Consulta GET /api/health; substituível nos testes. */
  load?: ((signal: AbortSignal) => Promise<HealthResponse>) | undefined;
}

/**
 * Rodapé fora da planta: guias, sobre, código-fonte e o estado do servidor, vindo de /api/health. A versão (critério da
 * Etapa 0) serve a quem mantém o site, então só aparece ao parar o mouse no estado e no
 * fim da página Sobre.
 */
export function SiteFooter({ load = fetchHealth }: SiteFooterProps) {
  const { t } = useTranslation();
  const [state, setState] = useState<HealthState>({ kind: 'loading' });

  useEffect(() => {
    const controller = new AbortController();
    load(controller.signal).then(
      (health) => setState({ kind: 'ok', health }),
      () => {
        if (!controller.signal.aborted) {
          setState({ kind: 'error' });
        }
      },
    );
    return () => controller.abort();
  }, [load]);

  return (
    <footer className="site-footer">
      <div className="site-footer__inner">
        <AppLink to={docsPath}>{t('home.footer.guides')}</AppLink>
        <AppLink to={aboutPath}>{t('home.footer.about')}</AppLink>
        <a href={repoUrl} target="_blank" rel="noopener">
          {t('home.footer.source')}
        </a>
        <span className="site-footer__status" data-testid="health-status" data-state={state.kind}>
          {state.kind === 'loading' && t('home.footer.statusLoading')}
          {state.kind === 'error' && t('home.footer.statusDown')}
          {state.kind === 'ok' && (
            <span
              data-testid="health-version"
              title={t('home.footer.version', { version: state.health.version })}
            >
              {t('home.footer.status')}
            </span>
          )}
        </span>
      </div>
    </footer>
  );
}
