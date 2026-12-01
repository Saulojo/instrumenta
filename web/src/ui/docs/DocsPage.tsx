import {
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  BookOpen,
  Cable,
  ChevronRight,
  CircleCheck,
  CircleDashed,
  CircuitBoard,
  Clock,
  Cpu,
  ExternalLink,
  Factory,
  House,
  Plug,
  Rocket,
  Search,
  SquareTerminal,
  type LucideIcon,
} from 'lucide-react';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Input } from '../../design/components';
import { cx } from '../../design/components/cx';
import { Icon } from '../../design/Icon';
import { AppLink } from '../AppLink';
import { translateDynamic } from '../format';
import { docPath, docsPath, repoUrl } from '../links';
import { searchText } from '../plant/TabLauncher';
import { docGroups, docs, findDoc, guideStatus, type Doc, type DocGroupId } from './content';
import { Markdown } from './Markdown';

/** Guia pedido no caminho (`/docs/codesys` → `codesys`); nulo na página inicial da documentação. */
export function docSlugFromPath(path: string): string | null {
  const match = /^\/docs\/([a-z0-9-]+)\/?$/.exec(path);
  return match?.[1] ?? null;
}

/** Ícone de cada grupo e de cada guia (só ilustram: o nome está sempre escrito ao lado). */
const groupIcons: Record<DocGroupId, LucideIcon> = {
  start: Rocket,
  masters: Plug,
  reference: BookOpen,
};
const guideIcons: Record<string, LucideIcon> = {
  modbus: Plug,
  codesys: Cpu,
  openplc: CircuitBoard,
  'tia-portal': Factory,
  python: SquareTerminal,
  com0com: Cable,
};
const guideIcon = (slug: string): LucideIcon => guideIcons[slug] ?? BookOpen;

export interface DocsPageProps {
  path: string;
}

/**
 * Documentação (T26), pública e sem login: navegação num painel à esquerda (grupos, ícones, busca com o
 * atalho "/"), o guia num painel em largura de leitura e "Nesta página" à direita, com a seção visível marcada.
 * Em telas estreitas, a navegação vira uma lista recolhível no topo e o sumário some.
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
    <div className={cx('docs', !doc && 'docs--wide')}>
      <DocsNav current={slug} />
      {slug === null ? <DocsHome /> : doc ? <DocArticle doc={doc} /> : <DocNotFound />}
      {doc && <Toc doc={doc} />}
    </div>
  );
}

function navLabel(t: Parameters<typeof translateDynamic>[0], slug: string): string {
  return translateDynamic(t, `docs.nav.${slug}`, slug);
}

function DocsNav({ current }: { current: string | null }) {
  const { t } = useTranslation();
  const [query, setQuery] = useState('');
  const searchId = useId();
  const search = useRef<HTMLInputElement>(null);
  const wanted = searchText(query.trim());

  useEffect(() => {
    // Atalho "/": vai para a busca (como em muitos sites de documentação), fora de campos de texto.
    function onKey(event: KeyboardEvent) {
      const target = event.target as HTMLElement | null;
      const typing =
        target?.isContentEditable === true ||
        ['INPUT', 'TEXTAREA', 'SELECT'].includes(target?.tagName ?? '');
      if (event.key === '/' && !typing && !event.ctrlKey && !event.metaKey && !event.altKey) {
        event.preventDefault();
        search.current?.focus();
      }
    }
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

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

  const link = (slug: string | null, children: ReactNode) => {
    const active = current === slug;
    return (
      <AppLink
        to={slug === null ? docsPath : docPath(slug)}
        className={cx('docs-nav__link', active && 'docs-nav__link--active')}
        aria-current={active ? 'page' : undefined}
      >
        {children}
      </AppLink>
    );
  };

  const list = (
    <>
      <div className="docs-nav__search">
        <label htmlFor={searchId} className="ui-visually-hidden">
          {t('docs.searchLabel')}
        </label>
        <Icon icon={Search} size={16} className="docs-nav__search-icon" />
        <Input
          ref={search}
          id={searchId}
          type="search"
          value={query}
          placeholder={t('docs.searchPlaceholder')}
          aria-keyshortcuts="/"
          onChange={(e) => setQuery(e.target.value)}
          data-testid="docs-search"
        />
        <kbd className="docs-nav__kbd" aria-hidden="true">
          /
        </kbd>
      </div>
      {wanted ? (
        <ul className="docs-nav__list" aria-live="polite">
          {results.length === 0 && <li className="docs-nav__empty">{t('docs.noResults')}</li>}
          {results.slice(0, 12).map((r) => (
            <li key={`${r.doc.slug}-${r.section ?? ''}`}>
              <AppLink to={docPath(r.doc.slug, r.section)} className="docs-nav__link">
                <Icon icon={guideIcon(r.doc.slug)} size={16} className="docs-nav__icon" />
                <span>
                  {r.section && (
                    <span className="docs-nav__result-guide">{navLabel(t, r.doc.slug)}</span>
                  )}
                  {r.text}
                </span>
              </AppLink>
            </li>
          ))}
        </ul>
      ) : (
        <>
          {link(
            null,
            <>
              <Icon icon={House} size={16} className="docs-nav__icon" />
              {t('docs.home')}
            </>,
          )}
          {docGroups.map((group) => (
            <div key={group.id} className="docs-nav__group">
              <p className="docs-nav__group-title">{t(`docs.groups.${group.id}`)}</p>
              <ul className="docs-nav__list">
                {docs
                  .filter((d) => d.group === group.id)
                  .map((d) => (
                    <li key={d.slug}>
                      {link(
                        d.slug,
                        <>
                          <Icon icon={guideIcon(d.slug)} size={16} className="docs-nav__icon" />
                          {navLabel(t, d.slug)}
                        </>,
                      )}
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
        <div className="docs-nav__panel">{list}</div>
      </details>
      <div className="docs-nav__full docs-nav__panel">{list}</div>
    </nav>
  );
}

function StatusChip({ slug }: { slug: string }) {
  const { t } = useTranslation();
  const status = guideStatus[slug] ?? 'untested';
  return (
    <span className={cx('docs-status', `docs-status--${status}`)}>
      <Icon icon={status === 'tested' ? CircleCheck : CircleDashed} size={16} />
      {t(`docs.status.${status}`)}
    </span>
  );
}

function ReadingTime({ doc }: { doc: Doc }) {
  const { t } = useTranslation();
  return (
    <span className="docs-meta">
      <Icon icon={Clock} size={16} />
      {t('docs.minutes', { count: doc.minutes })}
    </span>
  );
}

function DocsHome() {
  const { t } = useTranslation();
  const featured = docs[0];
  return (
    <div className="docs__main docs-home">
      <header className="docs-home__hero">
        <p className="ui-section-label">{t('docs.eyebrow')}</p>
        <h1 className="docs-home__title">{t('docs.heading')}</h1>
        <p className="docs-home__intro">{t('docs.intro')}</p>
      </header>

      {featured && (
        <AppLink
          to={docPath(featured.slug)}
          className="docs-featured"
          data-testid={`doc-card-${featured.slug}`}
        >
          <span className="docs-featured__icon">
            <Icon icon={Rocket} />
          </span>
          <span className="docs-featured__body">
            <span className="ui-section-label">{t('docs.startHere')}</span>
            <span className="docs-featured__title">{featured.title}</span>
            <span className="docs-featured__summary">{featured.summary}</span>
            <span className="docs-card__meta">
              <StatusChip slug={featured.slug} />
              <ReadingTime doc={featured} />
            </span>
          </span>
          <span className="docs-featured__cta">
            {t('docs.read')}
            <Icon icon={ArrowRight} size={16} className="docs-card__arrow" />
          </span>
        </AppLink>
      )}

      {docGroups
        .filter((group) => group.id !== 'start')
        .map((group) => (
          <section
            key={group.id}
            className="docs-home__group"
            aria-labelledby={`group-${group.id}`}
          >
            <h2 id={`group-${group.id}`} className="docs-home__group-title">
              <Icon icon={groupIcons[group.id]} />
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
                      <span className="docs-card__head">
                        <span className="docs-card__icon">
                          <Icon icon={guideIcon(d.slug)} />
                        </span>
                        <Icon icon={ArrowRight} size={16} className="docs-card__arrow" />
                      </span>
                      <span className="docs-card__title">{d.title}</span>
                      <span className="docs-card__summary">{d.summary}</span>
                      <span className="docs-card__meta">
                        <StatusChip slug={d.slug} />
                        <ReadingTime doc={d} />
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
  // O título vai no cabeçalho do guia; o resto do Markdown vai para o corpo.
  const body = doc.tokens.filter((token) => !(token.type === 'heading' && token.depth === 1));
  return (
    <article className="docs__main doc" data-testid="doc" data-slug={doc.slug}>
      <header className="doc__header">
        <nav aria-label={t('common.breadcrumb')} className="doc__breadcrumb">
          <AppLink to={docsPath} className="doc__crumb">
            {t('docs.home')}
          </AppLink>
          <Icon icon={ChevronRight} size={16} />
          <span>{t(`docs.groups.${doc.group}`)}</span>
        </nav>
        <div className="doc__heading">
          <span className="docs-card__icon docs-card__icon--lg">
            <Icon icon={guideIcon(doc.slug)} />
          </span>
          <h1 className="doc__title">{doc.title}</h1>
        </div>
        <div className="doc__meta">
          <StatusChip slug={doc.slug} />
          <ReadingTime doc={doc} />
          <a
            className="doc__source docs-meta"
            href={`${repoUrl}/blob/main/docs/guias/${doc.slug}.md`}
            target="_blank"
            rel="noopener"
          >
            <Icon icon={ExternalLink} size={16} />
            {t('docs.viewSource')}
            <span className="ui-visually-hidden"> ({t('common.opensNewTab')})</span>
          </a>
        </div>
      </header>

      <div className="doc__body">
        <Markdown tokens={body} />
      </div>

      <footer className="doc__footer">
        {previous ? (
          <AppLink to={docPath(previous.slug)} className="doc__pager-link">
            <span className="doc__pager-label">
              <Icon icon={ArrowLeft} size={16} />
              {t('docs.previous')}
            </span>
            {navLabel(t, previous.slug)}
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
            {navLabel(t, next.slug)}
          </AppLink>
        )}
      </footer>
    </article>
  );
}

/** "Nesta página": as seções do guia, com a que está visível marcada, e a volta ao topo. */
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
      <button type="button" className="docs-toc__top" onClick={() => window.scrollTo(0, 0)}>
        <Icon icon={ArrowUp} size={16} />
        {t('docs.backToTop')}
      </button>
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
