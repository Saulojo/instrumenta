import { lazy, Suspense, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { HomePage } from './home/HomePage';
import { IoMapPrintPage } from './IoMapPrintPage';
import { docsPath, scenariosPath } from './links';
import { ioMapPlantIdFromPath, plantIdFromPath, usePath } from './navigation';
import { PlantPage } from './plant/PlantPage';
import { ScenariosPage } from './scenarios/ScenariosPage';
import { SiteLayout } from './shell/SiteLayout';

/** A documentação (e o leitor de Markdown) só é baixada quando alguém a abre. */
const DocsPage = lazy(() => import('./docs/DocsPage'));

/**
 * Rotas: `/` início (T01), `/scenarios` cenários (T03), `/docs` e `/docs/{guia}` a documentação (T26),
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

  return (
    <SiteLayout path={path}>{path === scenariosPath ? <ScenariosPage /> : <HomePage />}</SiteLayout>
  );
}
