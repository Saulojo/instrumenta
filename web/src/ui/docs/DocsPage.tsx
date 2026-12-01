import { ArrowLeft, ArrowRight, ExternalLink, Search } from 'lucide-react';
import { useEffect, useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Chip, Input, SectionLabel } from '../../design/components';
import { cx } from '../../design/components/cx';
import { Icon } from '../../design/Icon';
import { AppLink } from '../AppLink';
import { translateDynamic } from '../format';
import { docPath, docsPath, repoUrl } from '../links';
import { searchText } from '../plant/TabLauncher';
import { docGroups, docs, findDoc, guideStatus, type Doc } from './content';
import { Markdown } from './Markdown';

/** Guia pedido no caminho (`/docs/codesys` → `codesys`); nulo na página inicial da documentação. */
export function docSlugFromPath(path: string): string | null {
  const match = /^\/docs\/([a-z0-9-]+)\/?$/.exec(path);
  return match?.[1] ?? null;
}

export interface DocsPageProps {
  path: string;
}

/**
 * Documentação (T26), pública e sem login: navegação por grupos com busca à esquerda, o guia no centro em
 * largura de leitura e "Nesta página" à direita (com a seção visível marcada). Em telas estreitas, a navegação
 * vira uma lista recolhível no topo e o sumário some.
 */
export default function DocsPage({ path }: DocsPageProps) {
  const slug = docSlugFromPath(path);
  const doc = slug ? findDoc(slug) : undefined;

  useEffect(() => {
    // Ao trocar de guia, vai para a seção pedida (#…) ou para o topo.
    const hash = decodeURIComponent(window.location.hash.slice(1));
    const target = hash ? document.getElementById(hash) : null;
    if (target) target.scrollIntoView();
    else window.scrollTo(0, 0);
  }, [slug]);

  return (
    <div className="docs">
      <DocsNav current={slug} />
      {slug === null ? <DocsHome /> : doc ? <DocArticle doc={doc} /> : <DocNotFound />}
      {doc && <Toc doc={doc} />}
    </div>
  );
}

function DocsNav({ current }: { current: string | null }) {
  const { t } = useTranslation();
  const [query, setQuery] = useState('');
  const searchId = useId();
  const wanted = searchText(query.trim());

  const results = wanted
    ? docs.flatMap((d) =>
        [
          { doc: d, section: undefined as string | undefined, text: d.title },
          ...d.headings
            .filter((h) => h.depth > 1)
            .map((h) => ({ doc: d, section: h.slug, text: h.text })),
        ].filter((r) => searchText(r.text).includes(wanted)),
      )
    : [];

  const list = (
    <>
      <div className="docs-nav__search">
        <label htmlFor={searchId} className="ui-visually-hidden">
          {t('docs.searchLabel')}
        </label>
        <Icon icon={Search} size={16} className="docs-nav__search-icon" />
        <Input
          id={searchId}
          type="search"
          value={query}
          placeholder={t('docs.searchPlaceholder')}
          onChange={(e) => setQuery(e.target.value)}
          data-testid="docs-search"
        />
      </div>
      {wanted ? (
        <ul className="docs-nav__list" aria-live="polite">
          {results.length === 0 && <li className="docs-nav__empty">{t('docs.noResults')}</li>}
          {results.slice(0, 12).map((r) => (
            <li key={`${r.doc.slug}-${r.section ?? ''}`}>
              <AppLink to={docPath(r.doc.slug, r.section)} className="docs-nav__link">
                {r.section ? (
                  <>
                    <span className="docs-nav__result-guide">
                      {translateDynamic(t, `docs.nav.${r.doc.slug}`, r.doc.slug)}
                    </span>
                    {r.text}
                  </>
                ) : (
                  r.text
                )}
              </AppLink>
            </li>
          ))}
        </ul>
      ) : (
        <>
          <AppLink
            to={docsPath}
            className={cx('docs-nav__link', current === null && 'docs-nav__link--active')}
            aria-current={current === null ? 'page' : undefined}
          >
            {t('docs.home')}
          </AppLink>
          {docGroups.map((group) => (
            <div key={group.id} className="docs-nav__group">
              <SectionLabel>{t(`docs.groups.${group.id}`)}</SectionLabel>
              <ul className="docs-nav__list">
                {docs
                  .filter((d) => d.group === group.id)
                  .map((d) => (
                    <li key={d.slug}>
                      <AppLink
                        to={docPath(d.slug)}
                        className={cx(
                          'docs-nav__link',
                          current === d.slug && 'docs-nav__link--active',
                        )}
                        aria-current={current === d.slug ? 'page' : undefined}
                      >
                        {translateDynamic(t, `docs.nav.${d.slug}`, d.slug)}
                      </AppLink>
                    </li>
                  ))}
              </ul>
            </div>
          ))}
        </>
      )}
    </>
  );

  return (
    <nav className="docs-nav" aria-label={t('docs.navLabel')}>
      <details className="docs-nav__compact">
        <summary className="docs-nav__summary">{t('docs.navLabel')}</summary>
        {list}
      </details>
      <div className="docs-nav__full">{list}</div>
    </nav>
  );
}

function StatusChip({ slug }: { slug: string }) {
  const { t } = useTranslation();
  const status = guideStatus[slug] ?? 'untested';
  return <Chip className="docs__status">{t(`docs.status.${status}`)}</Chip>;
}

function DocsHome() {
  const { t } = useTranslation();
  return (
    <div className="docs__main docs-home">
      <header className="docs-home__header">
        <p className="ui-section-label">{t('docs.eyebrow')}</p>
        <h1 className="doc__title">{t('docs.heading')}</h1>
        <p className="docs-home__intro">{t('docs.intro')}</p>
      </header>
      {docGroups.map((group) => (
        <section key={group.id} className="docs-home__group" aria-labelledby={`group-${group.id}`}>
          <h2 id={`group-${group.id}`} className="docs-home__group-title">
            {t(`docs.groups.${group.id}`)}
          </h2>
          <ul className="docs-home__cards">
            {docs
              .filter((d) => d.group === group.id)
              .map((d) => (
                <li key={d.slug}>
                  <AppLink
                    to={docPath(d.slug)}
                    className="docs-card"
                    data-testid={`doc-card-${d.slug}`}
                  >
                    <span className="docs-card__title">{d.title}</span>
                    <span className="docs-card__summary">{d.summary}</span>
                    <span className="docs-card__foot">
                      <StatusChip slug={d.slug} />
                      <Icon icon={ArrowRight} size={16} className="docs-card__arrow" />
                    </span>
                  </AppLink>
                </li>
              ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

function DocArticle({ doc }: { doc: Doc }) {
  const { t } = useTranslation();
  const index = docs.indexOf(doc);
  const previous = docs[index - 1];
  const next = docs[index + 1];
  return (
    <article className="docs__main doc" data-testid="doc" data-slug={doc.slug}>
      <div className="doc__meta">
        <nav aria-label={t('common.breadcrumb')} className="doc__breadcrumb">
          <AppLink to={docsPath} className="doc__link">
            {t('docs.home')}
          </AppLink>
          <span aria-hidden="true"> › </span>
          <span>{t(`docs.groups.${doc.group}`)}</span>
        </nav>
        <StatusChip slug={doc.slug} />
      </div>
      <Markdown tokens={doc.tokens} />
      <footer className="doc__footer">
        <div className="doc__pager">
          {previous ? (
            <AppLink to={docPath(previous.slug)} className="doc__pager-link">
              <span className="doc__pager-label">
                <Icon icon={ArrowLeft} size={16} />
                {t('docs.previous')}
              </span>
              {translateDynamic(t, `docs.nav.${previous.slug}`, previous.slug)}
            </AppLink>
          ) : (
            <span />
          )}
          {next && (
            <AppLink to={docPath(next.slug)} className="doc__pager-link doc__pager-link--next">
              <span className="doc__pager-label">
                {t('docs.next')}
                <Icon icon={ArrowRight} size={16} />
              </span>
              {translateDynamic(t, `docs.nav.${next.slug}`, next.slug)}
            </AppLink>
          )}
        </div>
        <a
          className="doc__link doc__source"
          href={`${repoUrl}/blob/main/docs/guias/${doc.slug}.md`}
          target="_blank"
          rel="noopener"
        >
          {t('docs.viewSource')}
          <Icon icon={ExternalLink} size={16} />
          <span className="ui-visually-hidden"> ({t('common.opensNewTab')})</span>
        </a>
      </footer>
    </article>
  );
}

/** "Nesta página": as seções do guia, com a que está visível marcada. */
function Toc({ doc }: { doc: Doc }) {
  const { t } = useTranslation();
  const sections = doc.headings.filter((h) => h.depth === 2);
  const [visible, setVisible] = useState<string | null>(null);

  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      (entries) => {
        const top = entries.filter((e) => e.isIntersecting).map((e) => e.target.id)[0];
        if (top) setVisible(top);
      },
      { rootMargin: '0px 0px -70% 0px' },
    );
    for (const heading of doc.headings) {
      const element = heading.depth === 2 ? document.getElementById(heading.slug) : null;
      if (element) observer.observe(element);
    }
    return () => observer.disconnect();
  }, [doc]);

  if (sections.length === 0) return <div className="docs__toc" />;
  return (
    <nav className="docs__toc" aria-label={t('docs.onThisPage')}>
      <p className="ui-section-label">{t('docs.onThisPage')}</p>
      <ul className="docs-toc__list">
        {sections.map((s) => (
          <li key={s.slug}>
            <a
              href={`#${s.slug}`}
              className={cx('docs-toc__link', visible === s.slug && 'docs-toc__link--active')}
              aria-current={visible === s.slug ? 'location' : undefined}
            >
              {s.text}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}

function DocNotFound() {
  const { t } = useTranslation();
  return (
    <div className="docs__main doc">
      <h1 className="doc__title">{t('docs.notFoundTitle')}</h1>
      <p className="doc__p">{t('docs.notFoundText')}</p>
      <AppLink to={docsPath} className="ui-button ui-button--primary">
        {t('docs.home')}
      </AppLink>
    </div>
  );
}
