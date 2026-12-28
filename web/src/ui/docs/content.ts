import { lexer, type Token, type Tokens } from 'marked';
import { docPath, repoUrl } from '../links';

/**
 * Conteúdo da documentação (T26): os guias de `docs/guias/*.md`, a fonte única (o GitHub mostra os mesmos
 * arquivos). Entram no build como texto e viram páginas aqui; as imagens de `docs/guias/img` viram arquivos do
 * site. São conteúdo, não texto de interface: os títulos dos grupos e os rótulos curtos ficam no arquivo de
 * idioma.
 */
const sources = import.meta.glob<string>('../../../../docs/guias/*.md', {
  query: '?raw',
  import: 'default',
  eager: true,
});
const images = import.meta.glob<string>('../../../../docs/guias/img/*.{png,jpg,jpeg,webp,svg}', {
  query: '?url',
  import: 'default',
  eager: true,
});

/**
 * Grupos e ordem da navegação, no modelo Diátaxis (tutorial, guias de tarefa, referência, explicação); cada
 * página é o nome do arquivo sem `.md`. O título da página (o `#` do Markdown) é o mesmo na navegação, nos
 * cartões e nos links entre páginas.
 */
export const docGroups = [
  { id: 'start', guides: ['primeiros-passos', 'conceitos'] },
  { id: 'masters', guides: ['modbus', 'codesys', 'openplc', 'tia-portal', 'python'] },
  {
    id: 'usage',
    guides: [
      'tela-da-planta',
      'contas',
      'compartilhar',
      'turmas',
      'graficos',
      'monitor-e-log',
      'configuracoes',
      'exportar',
    ],
  },
  { id: 'reference', guides: ['caldeira', 'mapa-e-escala', 'problemas'] },
] as const;
export type DocGroupId = (typeof docGroups)[number]['id'];

export interface DocHeading {
  depth: number;
  text: string;
  slug: string;
}

export interface Doc {
  slug: string;
  group: DocGroupId;
  title: string;
  /** Primeira frase do texto, para os cartões da página inicial da documentação. */
  summary: string;
  tokens: Token[];
  headings: DocHeading[];
  /** Tempo de leitura estimado, em minutos (cerca de 180 palavras por minuto, contando tabelas e código). */
  minutes: number;
}

/**
 * Âncora de um título como o GitHub faz (minúsculas, sem pontuação, espaços viram hífen), para os links entre
 * guias (`modbus.md#2-parear-o-mestre`) funcionarem igual aqui e lá.
 */
export function headingSlug(text: string): string {
  return text
    .trim()
    .toLowerCase()
    .replace(/<[^>]*>/g, '')
    .replace(/[^\p{L}\p{N}\s_-]/gu, '')
    .replace(/\s/g, '-');
}

/** Texto puro de um título com marcação (`` `x` ``, **x**, [x](y)). */
function plain(tokens: readonly Token[] | undefined, fallback: string): string {
  if (!tokens) return fallback;
  return tokens
    .map((t) => ('tokens' in t && t.tokens ? plain(t.tokens, t.raw) : 'text' in t ? t.text : ''))
    .join('');
}

/**
 * Para onde leva um link do guia: outro guia vira página do site (`modbus.md#x` → `/docs/modbus#x`); outro
 * arquivo do repositório vira o endereço dele no GitHub; endereço completo fica como está.
 */
export function resolveLink(href: string): { href: string; internal: boolean } {
  if (/^(https?:|mailto:)/.test(href)) return { href, internal: false };
  if (href.startsWith('#')) return { href, internal: true };
  const [path = '', hash] = href.split('#');
  const guide = /^(?:\.\/)?([a-z0-9-]+)\.md$/.exec(path);
  if (guide?.[1]) {
    return guide[1] === 'README'
      ? { href: '/docs', internal: true }
      : { href: docPath(guide[1], hash), internal: true };
  }
  // Caminho relativo a docs/guias, no repositório.
  const parts = ['docs', 'guias', ...path.split('/')];
  const resolved: string[] = [];
  for (const part of parts) {
    if (part === '..') resolved.pop();
    else if (part !== '.' && part !== '') resolved.push(part);
  }
  return {
    href: `${repoUrl}/blob/main/${resolved.join('/')}${hash ? `#${hash}` : ''}`,
    internal: false,
  };
}

/** Endereço de uma imagem do guia (`img/x.png`) no site; nulo se o arquivo não existe. */
export function imageUrl(src: string): string | null {
  if (/^https?:/.test(src)) return src;
  const name = src.replace(/^\.\//, '').replace(/^img\//, '');
  const entry = Object.entries(images).find(([path]) => path.endsWith(`/img/${name}`));
  return entry ? entry[1] : null;
}

function parse(slug: string, group: DocGroupId, source: string): Doc {
  const tokens = lexer(source);
  const headings = tokens
    .filter((t): t is Tokens.Heading => t.type === 'heading')
    .map((t) => {
      const text = plain(t.tokens, t.text);
      return { depth: t.depth, text, slug: headingSlug(text) };
    });
  const title = headings.find((h) => h.depth === 1)?.text ?? slug;
  const first = tokens.find((t): t is Tokens.Paragraph => t.type === 'paragraph');
  const summary = first ? (plain(first.tokens, first.text).split(/(?<=\.)\s/)[0] ?? '') : '';
  const words = source.split(/\s+/).filter(Boolean).length;
  const minutes = Math.max(1, Math.round(words / 180));
  return { slug, group, title, summary, tokens, headings, minutes };
}

function load(): Doc[] {
  const bySlug = new Map(
    Object.entries(sources).map(([path, text]) => [path.replace(/^.*\/([^/]+)\.md$/, '$1'), text]),
  );
  return docGroups.flatMap((group) =>
    group.guides.flatMap((slug) => {
      const source = bySlug.get(slug);
      return source === undefined ? [] : [parse(slug, group.id, source)];
    }),
  );
}

/** Todos os guias, na ordem da navegação. */
export const docs: readonly Doc[] = load();

export function findDoc(slug: string): Doc | undefined {
  return docs.find((d) => d.slug === slug);
}
