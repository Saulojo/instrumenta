import {
  Check,
  Copy,
  Info,
  Lightbulb,
  Link as LinkIcon,
  TriangleAlert,
  type LucideIcon,
} from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { lexer, type Token, type Tokens } from 'marked';
import { Button, Dialog, Notice, Table, type NoticeTone } from '../../design/components';
import { Icon } from '../../design/Icon';
import { AppLink } from '../AppLink';
import { headingSlug, imageUrl, resolveLink } from './content';

/**
 * Guia em Markdown renderizado com os componentes do sistema de design, sem HTML vindo do texto (nada de
 * `dangerouslySetInnerHTML`): título com âncora, tabela, aviso (citação ou alerta do GitHub, `> [!TIP]`),
 * código com Copiar, figura com legenda e zoom, link para outro guia pela navegação do site.
 */
export function Markdown({ tokens }: { tokens: readonly Token[] }) {
  return <>{blocks(tokens)}</>;
}

function blocks(tokens: readonly Token[]): ReactNode[] {
  return tokens.map((token, index) => <Block key={index} token={token} />);
}

function inline(tokens: readonly Token[] | undefined, fallback = ''): ReactNode {
  if (!tokens) return fallback;
  return tokens.map((token, index) => <Inline key={index} token={token} />);
}

/** Alerta do GitHub (`> [!NOTE]`) no começo de uma citação → tom, ícone e classe do aviso. */
const alerts: Record<
  string,
  { tone: NoticeTone; icon: LucideIcon; kind: 'note' | 'tip' | 'warning' }
> = {
  NOTE: { tone: 'info', icon: Info, kind: 'note' },
  TIP: { tone: 'info', icon: Lightbulb, kind: 'tip' },
  IMPORTANT: { tone: 'attention', icon: TriangleAlert, kind: 'warning' },
  WARNING: { tone: 'attention', icon: TriangleAlert, kind: 'warning' },
  CAUTION: { tone: 'attention', icon: TriangleAlert, kind: 'warning' },
};

function Block({ token }: { token: Token }) {
  switch (token.type) {
    case 'heading':
      return <Heading token={token as Tokens.Heading} />;
    case 'paragraph': {
      const paragraph = token as Tokens.Paragraph;
      const only = paragraph.tokens.filter((t) => !(t.type === 'text' && t.raw.trim() === ''));
      if (only.length === 1 && only[0]?.type === 'image') {
        return <Figure token={only[0] as Tokens.Image} />;
      }
      return <p className="doc__p">{inline(paragraph.tokens, paragraph.text)}</p>;
    }
    case 'text': {
      const text = token as Tokens.Text;
      return <>{inline(text.tokens, text.text)}</>;
    }
    case 'list': {
      const list = token as Tokens.List;
      const items = list.items.map((item, index) => (
        <li key={index} className="doc__li">
          {item.task && <input type="checkbox" checked={item.checked ?? false} readOnly disabled />}
          {blocks(item.tokens)}
        </li>
      ));
      return list.ordered ? (
        <ol className="doc__list" start={typeof list.start === 'number' ? list.start : undefined}>
          {items}
        </ol>
      ) : (
        <ul className="doc__list">{items}</ul>
      );
    }
    case 'table': {
      const table = token as Tokens.Table;
      return (
        <Table className="doc__table">
          <thead>
            <tr>
              {table.header.map((cell, index) => (
                <th key={index} scope="col" style={{ textAlign: cell.align ?? undefined }}>
                  {inline(cell.tokens, cell.text)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {table.rows.map((row, r) => (
              <tr key={r}>
                {row.map((cell, c) => (
                  <td key={c} style={{ textAlign: cell.align ?? undefined }}>
                    {inline(cell.tokens, cell.text)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </Table>
      );
    }
    case 'blockquote':
      return <Callout token={token as Tokens.Blockquote} />;
    case 'code':
      return <CodeBlock token={token as Tokens.Code} />;
    case 'hr':
      return <hr className="doc__hr" />;
    default:
      // space, html e o que mais vier: nada (o guia não depende de HTML embutido).
      return null;
  }
}

function Heading({ token }: { token: Tokens.Heading }) {
  const { t } = useTranslation();
  const text = token.tokens.map((x) => ('text' in x ? x.text : '')).join('');
  const slug = headingSlug(text);
  const content = inline(token.tokens, token.text);
  if (token.depth === 1) {
    return (
      <h1 id={slug} className="doc__title">
        {content}
      </h1>
    );
  }
  const Tag = token.depth === 2 ? 'h2' : token.depth === 3 ? 'h3' : 'h4';
  return (
    <Tag id={slug} className={`doc__h doc__h--${token.depth}`}>
      {content}
      <a className="doc__anchor" href={`#${slug}`} aria-label={t('docs.anchor', { section: text })}>
        <Icon icon={LinkIcon} size={16} />
      </a>
    </Tag>
  );
}

function Callout({ token }: { token: Tokens.Blockquote }) {
  const { t } = useTranslation();
  const [first, ...rest] = token.tokens;
  let alert: (typeof alerts)[string] = { tone: 'info', icon: Info, kind: 'note' };
  let title: string | undefined;
  let body = token.tokens;
  if (first?.type === 'paragraph') {
    const match = /^\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]\s*/.exec(first.raw);
    if (match?.[1]) {
      alert = alerts[match[1]] ?? alert;
      title = t(`docs.alerts.${match[1].toLowerCase() as 'note'}`);
      const text = first.raw.slice(match[0].length);
      body = [...(text.trim() ? lexerParagraph(text) : []), ...rest];
    }
  }
  return (
    <Notice
      tone={alert.tone}
      icon={alert.icon}
      live="none"
      title={title}
      className={`doc__callout doc__callout--${alert.kind}`}
    >
      {blocks(body)}
    </Notice>
  );
}

/** O resto do alerta, sem o marcador [!X], de novo como Markdown (negrito, código, links). */
function lexerParagraph(text: string): Token[] {
  return lexer(text.replace(/^>\s?/gm, ''));
}

function CodeBlock({ token }: { token: Tokens.Code }) {
  const { t } = useTranslation();
  const [copied, setCopied] = useState(false);
  return (
    <div className="doc__code">
      <div className="doc__code-bar">
        <span className="doc__code-lang">{token.lang || t('docs.code')}</span>
        <Button
          size="sm"
          variant="ghost"
          icon={copied ? Check : Copy}
          onClick={() => {
            void navigator.clipboard?.writeText(token.text).then(() => {
              setCopied(true);
              setTimeout(() => setCopied(false), 2000);
            });
          }}
        >
          {copied ? t('docs.copied') : t('common.copy')}
        </Button>
      </div>
      <pre className="doc__pre" tabIndex={0}>
        <code>{token.text}</code>
      </pre>
    </div>
  );
}

function Figure({ token }: { token: Tokens.Image }) {
  const { t } = useTranslation();
  const [zoom, setZoom] = useState(false);
  const src = imageUrl(token.href);
  if (!src) return null;
  const caption = token.title || token.text;
  return (
    <figure className="doc__figure">
      <button
        type="button"
        className="doc__figure-button"
        aria-label={t('docs.zoomImage', { caption })}
        onClick={() => setZoom(true)}
      >
        <img src={src} alt={token.text} className="doc__img" />
      </button>
      {caption && <figcaption className="doc__caption">{caption}</figcaption>}
      <Dialog open={zoom} onClose={() => setZoom(false)} title={caption} className="doc__zoom">
        <img src={src} alt={token.text} className="doc__zoom-img" />
      </Dialog>
    </figure>
  );
}

function Inline({ token }: { token: Token }) {
  const { t } = useTranslation();
  switch (token.type) {
    case 'text':
    case 'escape': {
      const text = token as Tokens.Text;
      return text.tokens ? <>{inline(text.tokens)}</> : <>{text.text}</>;
    }
    case 'strong':
      return <strong>{inline((token as Tokens.Strong).tokens)}</strong>;
    case 'em':
      return <em>{inline((token as Tokens.Em).tokens)}</em>;
    case 'del':
      return <del>{inline((token as Tokens.Del).tokens)}</del>;
    case 'codespan':
      return <code className="doc__code-inline">{(token as Tokens.Codespan).text}</code>;
    case 'br':
      return <br />;
    case 'image': {
      const image = token as Tokens.Image;
      const src = imageUrl(image.href);
      return src ? <img src={src} alt={image.text} className="doc__img-inline" /> : null;
    }
    case 'link': {
      const link = token as Tokens.Link;
      const target = resolveLink(link.href);
      const content = inline(link.tokens, link.text);
      if (target.internal && !target.href.startsWith('#')) {
        return (
          <AppLink to={target.href} className="doc__link">
            {content}
          </AppLink>
        );
      }
      if (target.internal) {
        return (
          <a href={target.href} className="doc__link">
            {content}
          </a>
        );
      }
      return (
        <a href={target.href} className="doc__link" target="_blank" rel="noopener">
          {content}
          <span className="ui-visually-hidden"> ({t('common.opensNewTab')})</span>
        </a>
      );
    }
    default:
      return null;
  }
}
