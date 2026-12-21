import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { fetchHealth, type HealthResponse } from '../../net/health';
import { AppLink } from '../AppLink';
import { docsPath } from '../links';

type HealthState = { kind: 'loading' } | { kind: 'ok'; health: HealthResponse } | { kind: 'error' };

export interface SiteFooterProps {
  /** Consulta GET /api/health; substituível nos testes. */
  load?: ((signal: AbortSignal) => Promise<HealthResponse>) | undefined;
}

/**
 * Rodapé fora da planta: guias, a instituição (D60: o nome da UFU no site) e o estado do servidor com a versão vinda de /api/health (critério da Etapa 0;
 * na D2 a informação saiu do corpo da página inicial para o rodapé, como no protótipo).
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
        <span data-testid="footer-institution">{t('home.footer.institution')}</span>
        <span className="site-footer__status" data-testid="health-status" data-state={state.kind}>
          {state.kind === 'loading' && t('home.footer.statusLoading')}
          {state.kind === 'error' && t('home.footer.statusDown')}
          {state.kind === 'ok' && (
            <span data-testid="health-version">
              {t('home.footer.status', { version: state.health.version })}
            </span>
          )}
        </span>
      </div>
    </footer>
  );
}
