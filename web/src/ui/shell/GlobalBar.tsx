import { BookOpen } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Icon } from '../../design/Icon';
import { AppLink } from '../AppLink';
import { docsPath, scenariosPath } from '../links';
import { Logo } from './Logo';
import { ThemeMenu } from './ThemeMenu';

export interface GlobalBarProps {
  /** Caminho atual, para marcar o item ativo (aria-current). */
  path: string;
}

/**
 * Barra global (T02), fora da planta: logotipo (início), Cenários, Documentação (T26) e o tema. Entrar, Minhas plantas,
 * Turmas e o idioma entram com as contas e as traduções (Etapas 10 a 13).
 */
export function GlobalBar({ path }: GlobalBarProps) {
  const { t } = useTranslation();
  const onScenarios = path === scenariosPath;
  const onDocs = path === docsPath || path.startsWith(`${docsPath}/`);
  return (
    <header className="global-bar">
      <AppLink to="/" className="global-bar__brand" aria-label={t('nav.homeLink')}>
        <Logo />
      </AppLink>
      <nav className="global-bar__nav" aria-label={t('nav.label')}>
        <AppLink
          to={scenariosPath}
          className={onScenarios ? 'global-bar__link global-bar__link--active' : 'global-bar__link'}
          aria-current={onScenarios ? 'page' : undefined}
        >
          {t('nav.scenarios')}
        </AppLink>
        <AppLink
          to={docsPath}
          className={onDocs ? 'global-bar__link global-bar__link--active' : 'global-bar__link'}
          aria-current={onDocs ? 'page' : undefined}
        >
          <Icon icon={BookOpen} size={18} />
          {t('nav.docs')}
        </AppLink>
      </nav>
      <div className="global-bar__end">
        <ThemeMenu />
      </div>
    </header>
  );
}
