import { Activity, ArrowRight, Box, Plug, type LucideIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Chip } from '../../design/components';
import { Icon } from '../../design/Icon';
import { AccountsStatuses } from '../../net/contracts.generated';
import { useSession } from '../../net/session';
import { AppLink } from '../AppLink';
import { docsPath, loginPath, plantsPath, scenariosPath } from '../links';
import { ScenarioList, type ScenarioListProps } from '../scenarios/ScenarioList';
import { ScenarioSketch } from '../scenarios/ScenarioSketch';

const steps: { key: 'open' | 'connect' | 'control'; icon: LucideIcon }[] = [
  { key: 'open', icon: Box },
  { key: 'connect', icon: Plug },
  { key: 'control', icon: Activity },
];

const masters = ['codesys', 'openplc', 'tia', 'plcsim', 'scada', 'nodered', 'python'] as const;

/**
 * Página inicial (T01): o que é o site e como começar sem conta, como funciona, os cenários e os mestres
 * compatíveis. O cartão de professores entra com as turmas (Etapa 12); a figura é um esquema fixo, sem valores (D01).
 */
export function HomePage(props: Pick<ScenarioListProps, 'load' | 'create' | 'onCreated'>) {
  const { t } = useTranslation();
  const session = useSession();
  return (
    <div className="home">
      <section className="home__hero" aria-labelledby="home-title">
        <div className="home__hero-inner">
          <div className="home__pitch">
            <p className="ui-section-label">{t('home.eyebrow')}</p>
            <h1 id="home-title" className="home__title">
              {t('home.heading')}
            </h1>
            <p className="home__intro">{t('home.intro')}</p>
            {session?.account ? (
              <div className="home__actions">
                <AppLink to={plantsPath} className="ui-button ui-button--primary ui-button--lg">
                  {t('nav.myPlants')}
                </AppLink>
                <AppLink to={scenariosPath} className="ui-button ui-button--lg">
                  {t('myPlants.newPlant')}
                </AppLink>
              </div>
            ) : (
              <>
                <div className="home__actions">
                  <AppLink
                    to={scenariosPath}
                    className="ui-button ui-button--primary ui-button--lg"
                  >
                    {t('home.tryWithoutAccount')}
                  </AppLink>
                  {session && session.accounts !== AccountsStatuses.disabled && (
                    <AppLink to={loginPath} className="ui-button ui-button--lg">
                      {t('home.signInOrSignUp')}
                    </AppLink>
                  )}
                </div>
                <p className="home__limit">{t('home.visitorLimit')}</p>
              </>
            )}
          </div>
          <figure className="home__figure">
            <ScenarioSketch scenarioId="caldeira" />
          </figure>
        </div>
      </section>

      <section className="home__section" aria-labelledby="home-how">
        <h2 id="home-how" className="home__heading">
          {t('home.howItWorks')}
        </h2>
        <ol className="home__steps">
          {steps.map((step) => (
            <li key={step.key} className="home__step">
              <span className="home__step-icon">
                <Icon icon={step.icon} />
              </span>
              <h3 className="home__step-title">{t(`home.steps.${step.key}.title`)}</h3>
              <p className="home__step-text">{t(`home.steps.${step.key}.text`)}</p>
            </li>
          ))}
        </ol>
      </section>

      <section className="home__section" aria-labelledby="home-scenarios">
        <h2 id="home-scenarios" className="home__heading">
          {t('home.scenariosHeading')}
        </h2>
        <ScenarioList {...props} variant="compact" headingLevel={3} />
      </section>

      <section className="home__section" aria-labelledby="home-masters">
        <div className="home__card">
          <h2 id="home-masters" className="home__card-title">
            {t('home.worksWith')}
          </h2>
          <ul className="home__chips">
            {masters.map((key) => (
              <li key={key}>
                <Chip>{t(`home.masters.${key}`)}</Chip>
              </li>
            ))}
          </ul>
          <AppLink to={docsPath} className="home__link">
            {t('home.guidesLink')}
            <Icon icon={ArrowRight} size={16} />
          </AppLink>
        </div>
      </section>
    </div>
  );
}
