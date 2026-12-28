import { FlaskConical, GraduationCap, Presentation, type LucideIcon } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { cx } from '../../design/components/cx';
import { Icon } from '../../design/Icon';
import { fetchHealth, type HealthResponse } from '../../net/health';
import { AppLink } from '../AppLink';
import { docsPath, repoUrl, scenariosPath } from '../links';
import { SignalLoop } from './SignalLoop';
import { useSeen } from './useSeen';

const audiences: { key: 'students' | 'teachers' | 'researchers'; icon: LucideIcon }[] = [
  { key: 'students', icon: GraduationCap },
  { key: 'teachers', icon: Presentation },
  { key: 'researchers', icon: FlaskConical },
];

/** Bloco que entra suave quando aparece na tela; `order` atrasa um pouco cada vizinho. */
function Reveal({
  order = 0,
  className,
  children,
}: {
  order?: number;
  className?: string;
  children: ReactNode;
}) {
  const [ref, seen] = useSeen<HTMLDivElement>();
  return (
    <div
      ref={ref}
      className={cx('about__reveal', seen && 'about__reveal--seen', className)}
      style={{ transitionDelay: `calc(${order} * var(--motion-duration-fast))` }}
    >
      {children}
    </div>
  );
}

/** `0.1.0+5a27c6a…` vira `0.1.0 (5a27c6a7)`: o bastante para achar o commit. */
export function shortVersion(version: string): string {
  const [number, commit] = version.split('+');
  return commit ? `${number} (${commit.slice(0, 8)})` : version;
}

export interface AboutPageProps {
  /** Consulta GET /api/health; substituível nos testes. */
  load?: ((signal: AbortSignal) => Promise<HealthResponse>) | undefined;
}

/** Sobre (T27): o que é o Instrumenta, como uma malha funciona nele, para quem é e quem faz. */
export function AboutPage({ load = fetchHealth }: AboutPageProps) {
  const { t } = useTranslation();
  const [version, setVersion] = useState<string>();

  useEffect(() => {
    const controller = new AbortController();
    load(controller.signal).then(
      (health) => setVersion(health.version),
      () => undefined, // o rodapé já diz se o servidor está fora do ar
    );
    return () => controller.abort();
  }, [load]);

  return (
    <div className="about">
      <header className="about__hero">
        <div className="about__hero-inner">
          <p className="ui-section-label about__enter">{t('about.eyebrow')}</p>
          <h1 className="about__title about__enter">{t('about.heading')}</h1>
          <p className="about__intro about__enter">{t('about.intro')}</p>
        </div>
      </header>

      <section className="about__section" aria-labelledby="about-loop">
        <Reveal>
          <h2 id="about-loop" className="about__heading">
            {t('about.loop.heading')}
          </h2>
          <p className="about__lead">{t('about.loop.intro')}</p>
        </Reveal>
        <SignalLoop />
      </section>

      <section className="about__section" aria-labelledby="about-audience">
        <Reveal>
          <h2 id="about-audience" className="about__heading">
            {t('about.audience.heading')}
          </h2>
        </Reveal>
        <div className="about__cards">
          {audiences.map(({ key, icon }, index) => (
            <Reveal key={key} order={index} className="about__card">
              <span className="home__step-icon">
                <Icon icon={icon} />
              </span>
              <h3 className="about__card-title">{t(`about.audience.${key}.title`)}</h3>
              <p className="about__card-text">{t(`about.audience.${key}.text`)}</p>
            </Reveal>
          ))}
        </div>
      </section>

      <section className="about__section" aria-labelledby="about-makers">
        <Reveal className="about__columns">
          <div>
            <h2 id="about-makers" className="about__heading">
              {t('about.makers.heading')}
            </h2>
            <p className="about__lead">{t('about.makers.text')}</p>
          </div>
          <div>
            <h2 className="about__heading">{t('about.code.heading')}</h2>
            <p className="about__lead">
              {t('about.code.text')}{' '}
              <a href={`${repoUrl}/issues`} target="_blank" rel="noopener">
                {t('about.code.contact')}
              </a>
            </p>
          </div>
        </Reveal>
        <Reveal className="about__actions">
          <AppLink to={scenariosPath} className="ui-button ui-button--primary ui-button--lg">
            {t('about.open')}
          </AppLink>
          <AppLink to={docsPath} className="ui-button ui-button--lg">
            {t('about.docs')}
          </AppLink>
        </Reveal>
        {version && (
          <p className="about__version" data-testid="about-version">
            {t('home.footer.version', { version: shortVersion(version) })}
          </p>
        )}
      </section>
    </div>
  );
}
