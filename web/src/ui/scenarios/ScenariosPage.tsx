import { useTranslation } from 'react-i18next';
import { ScenarioList, type ScenarioListProps } from './ScenarioList';

/** Seleção de cenários (T03). */
export function ScenariosPage(props: Omit<ScenarioListProps, 'variant' | 'headingLevel'>) {
  const { t } = useTranslation();
  return (
    <div className="page">
      <header className="page__header">
        <h1 className="page__title">{t('scenarios.heading')}</h1>
        <p className="page__intro">{t('scenarios.intro')}</p>
      </header>
      <ScenarioList {...props} variant="full" headingLevel={2} />
      <p className="page__note">{t('scenarios.packagesNote')}</p>
    </div>
  );
}
