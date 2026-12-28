import { BookOpen, LogIn } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Icon } from '../../design/Icon';
import { AccountsStatuses } from '../../net/contracts.generated';
import { useSession } from '../../net/session';
import { AppLink } from '../AppLink';
import { classesPath, docsPath, loginPath, plantsPath, scenariosPath } from '../links';
import { AccountMenu } from './AccountMenu';
import { Logo } from './Logo';
import { ThemeMenu } from './ThemeMenu';

export interface GlobalBarProps {
  /** Caminho atual, para marcar o item ativo (aria-current). */
  path: string;
}

/**
 * Barra global (T02), fora da planta: logotipo (início), Cenários, Minhas plantas e Turmas (com conta), Documentação
 * (T26), Entrar ou o menu da conta, e o tema. O idioma entra com a Etapa 13.
 */
export function GlobalBar({ path }: GlobalBarProps) {
  const { t } = useTranslation();
  const session = useSession();
  const account = session?.account ?? null;
  const onScenarios = path === scenariosPath;
  const onPlants = path === plantsPath;
  const onClasses = path === classesPath || path.startsWith(`${classesPath}/`);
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
        {account && (
          <AppLink
            to={plantsPath}
            className={onPlants ? 'global-bar__link global-bar__link--active' : 'global-bar__link'}
            aria-current={onPlants ? 'page' : undefined}
          >
            {t('nav.myPlants')}
          </AppLink>
        )}
        {account && (
          <AppLink
            to={classesPath}
            className={onClasses ? 'global-bar__link global-bar__link--active' : 'global-bar__link'}
            aria-current={path === classesPath ? 'page' : undefined}
          >
            {t('nav.classes')}
          </AppLink>
        )}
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
        {account ? (
          <AccountMenu account={account} />
        ) : (
          session &&
          session.accounts !== AccountsStatuses.disabled &&
          path !== loginPath && (
            <AppLink to={loginPath} className="ui-button ui-button--sm">
              <Icon icon={LogIn} size={16} />
              {t('nav.signIn')}
            </AppLink>
          )
        )}
        <ThemeMenu />
      </div>
    </header>
  );
}
