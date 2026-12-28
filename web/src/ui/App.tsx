import { lazy, Suspense, useEffect, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { AccountsStatuses } from '../net/contracts.generated';
import { refreshSession, useSession } from '../net/session';
import { AboutPage } from './about/AboutPage';
import { AccountPage } from './account/AccountPage';
import { ConfirmEmailPage, ResetPasswordPage } from './account/EmailLinkPages';
import { LoginPage } from './account/LoginPage';
import { MyPlantsPage } from './account/MyPlantsPage';
import { ActivityLivePage } from './classes/ActivityLivePage';
import { ClassesPage } from './classes/ClassesPage';
import { ClassPage } from './classes/ClassPage';
import { HomePage } from './home/HomePage';
import { IoMapPrintPage } from './IoMapPrintPage';
import {
  aboutPath,
  accountPath,
  classesPath,
  confirmEmailPath,
  docsPath,
  joinPath,
  loginPath,
  plantsPath,
  resetPasswordPath,
  scenariosPath,
} from './links';
import { classRouteFromPath, ioMapPlantIdFromPath, plantIdFromPath, usePath } from './navigation';
import { PlantPage } from './plant/PlantPage';
import { ScenariosPage } from './scenarios/ScenariosPage';
import { JoinPage } from './share/JoinPage';
import { SiteLayout } from './shell/SiteLayout';

/** A documentação (e o leitor de Markdown) só é baixada quando alguém a abre. */
const DocsPage = lazy(() => import('./docs/DocsPage'));

/** Intervalo para consultar de novo as contas quando estão fora do ar. */
export const accountsRetryMs = 10_000;

/**
 * Rotas: `/` início (T01), `/scenarios` cenários (T03), `/login` entrar e criar conta (T13), `/plants` minhas
 * plantas (T14), `/classes` turmas (T16), `/classes/{id}` uma turma (T17) e `/classes/{id}/activities/{id}/live` o
 * painel do professor (T18), `/join` entrar com um código, `/account` a conta (e as páginas dos links dos e-mails), `/docs` e `/docs/{guia}` a documentação (T26), `/about` sobre (T27),
 * `/plants/{id}` a planta e `/plants/{id}/io-map` o mapa de I/O para imprimir. Fora da planta, barra global e rodapé (T02); na planta, a barra de abas (D49).
 */
export function App() {
  const { t } = useTranslation();
  const path = usePath();
  const plantId = plantIdFromPath(path);
  const ioMapPlantId = ioMapPlantIdFromPath(path);

  useEffect(() => {
    document.title = t('app.title');
  }, [t]);

  const accountsDown = useSession()?.accounts === AccountsStatuses.unavailable;
  useEffect(() => {
    void refreshSession();
  }, []);
  useEffect(() => {
    // O banco pode voltar sozinho: a página se recupera sem ser recarregada.
    if (!accountsDown) return;
    const timer = setInterval(() => void refreshSession(), accountsRetryMs);
    return () => clearInterval(timer);
  }, [accountsDown]);

  if (ioMapPlantId) {
    return <IoMapPrintPage plantId={ioMapPlantId} />;
  }

  if (plantId) {
    return <PlantPage key={plantId} plantId={plantId} />;
  }

  if (path === docsPath || path.startsWith(`${docsPath}/`)) {
    return (
      <SiteLayout path={path}>
        <Suspense fallback={<p className="docs__loading">{t('docs.loading')}</p>}>
          <DocsPage path={path} />
        </Suspense>
      </SiteLayout>
    );
  }

  return <SiteLayout path={path}>{sitePage(path)}</SiteLayout>;
}

function sitePage(path: string): ReactNode {
  const route = classRouteFromPath(path);
  if (route?.activityId) {
    return (
      <ActivityLivePage
        key={route.activityId}
        classId={route.classId}
        activityId={route.activityId}
      />
    );
  }
  if (route) return <ClassPage key={route.classId} classId={route.classId} />;
  switch (path.replace(/(.)\/$/, '$1')) {
    case scenariosPath:
      return <ScenariosPage />;
    case aboutPath:
      return <AboutPage />;
    case loginPath:
      return <LoginPage />;
    case plantsPath:
      return <MyPlantsPage />;
    case classesPath:
      return <ClassesPage />;
    case joinPath:
      return <JoinPage />;
    case accountPath:
      return <AccountPage />;
    case confirmEmailPath:
      return <ConfirmEmailPage />;
    case resetPasswordPath:
      return <ResetPasswordPage />;
    default:
      return <HomePage />;
  }
}
