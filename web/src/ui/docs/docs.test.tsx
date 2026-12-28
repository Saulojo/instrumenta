import { fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { docs, findDoc, headingSlug, imageUrl, resolveLink } from './content';
import DocsPage, { docSlugFromPath } from './DocsPage';
import { Markdown } from './Markdown';
import { lexer, type Token, type Tokens } from 'marked';

afterEach(() => window.history.replaceState(null, '', '/'));

describe('documentação (T26): conteúdo', () => {
  it('lê as páginas de docs/guias na ordem da navegação, com título e seções', () => {
    expect(docs.map((d) => d.slug)).toEqual([
      'primeiros-passos',
      'conceitos',
      'modbus',
      'codesys',
      'openplc',
      'tia-portal',
      'python',
      'tela-da-planta',
      'contas',
      'compartilhar',
      'turmas',
      'graficos',
      'monitor-e-log',
      'configuracoes',
      'exportar',
      'caldeira',
      'mapa-e-escala',
      'problemas',
    ]);
    const codesys = findDoc('codesys');
    expect(codesys?.title).toBe('CODESYS');
    expect(codesys?.headings.some((h) => h.slug === 'instalar-e-ligar-o-soft-plc')).toBe(true);
  });

  it('é documentação de uso: sem etapas do projeto, sem links para validações', () => {
    for (const doc of docs) {
      const text = JSON.stringify(doc.tokens);
      expect(text, doc.slug).not.toMatch(/\bEtapa \d|docs\/validacao|rascunho|descritivo/);
    }
  });

  it('todo link entre páginas leva a uma página que existe, com o título dela; toda imagem existe', () => {
    const slugs = new Set(docs.map((d) => d.slug));
    const visit = (tokens: readonly Token[], doc: string) => {
      for (const token of tokens) {
        if (token.type === 'link') {
          const link = token as Tokens.Link;
          const target = resolveLink(link.href);
          const slug = /^\/docs\/([a-z0-9-]+)/.exec(target.href)?.[1];
          if (target.internal && slug) {
            expect(slugs.has(slug), `${doc}: ${link.href}`).toBe(true);
            const title = findDoc(slug)?.title;
            const anchor = target.href.split('#')[1];
            if (anchor) {
              const anchors = findDoc(slug)?.headings.map((h) => h.slug);
              expect(anchors, `${doc}: ${link.href}`).toContain(anchor);
            }
            // O texto do link é o título da página (ou o nome do arquivo, em código).
            if (!link.text.startsWith('`')) expect(link.text, `${doc}: ${link.href}`).toBe(title);
          }
        }
        if (token.type === 'image') {
          expect(imageUrl((token as Tokens.Image).href), `${doc}: ${token.raw}`).not.toBeNull();
        }
        const children = [
          ...('tokens' in token && token.tokens ? token.tokens : []),
          ...('items' in token && Array.isArray(token.items) ? (token.items as Token[]) : []),
          ...(token.type === 'table'
            ? [
                ...(token as Tokens.Table).header.flatMap((c) => c.tokens),
                ...(token as Tokens.Table).rows.flatMap((r) => r.flatMap((c) => c.tokens)),
              ]
            : []),
        ];
        visit(children, doc);
      }
    };
    for (const doc of docs) visit(doc.tokens, doc.slug);
  });

  it('âncoras como as do GitHub', () => {
    expect(headingSlug('1. Instalar e ligar o soft-PLC')).toBe('1-instalar-e-ligar-o-soft-plc');
    expect(headingSlug('Autorizar o mestre (pareamento)')).toBe('autorizar-o-mestre-pareamento');
    expect(headingSlug('Python (`pymodbus`)')).toBe('python-pymodbus');
  });

  it('link para outro guia fica no site; para outro arquivo, vai ao GitHub', () => {
    expect(resolveLink('modbus.md')).toEqual({ href: '/docs/modbus', internal: true });
    expect(resolveLink('modbus.md#2-parear')).toEqual({
      href: '/docs/modbus#2-parear',
      internal: true,
    });
    expect(resolveLink('../../tools/codesys/PLC_PRG.st').href).toBe(
      'https://github.com/Saulojo/instrumenta/blob/main/tools/codesys/PLC_PRG.st',
    );
    expect(resolveLink('../validacao/etapa-06.md').href).toMatch(
      /\/blob\/main\/docs\/validacao\/etapa-06\.md$/,
    );
    expect(resolveLink('https://pymodbus.readthedocs.io').internal).toBe(false);
  });

  it('o caminho diz o guia', () => {
    expect(docSlugFromPath('/docs')).toBeNull();
    expect(docSlugFromPath('/docs/tia-portal')).toBe('tia-portal');
  });
});

describe('documentação (T26): página', () => {
  it('a página inicial destaca os primeiros passos e mostra um cartão por página, com o título', () => {
    render(<DocsPage path="/docs" />);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
      'Documentação do Instrumenta',
    );
    expect(screen.getByTestId('doc-card-primeiros-passos')).toHaveTextContent('Comece por aqui');
    expect(screen.getByRole('heading', { name: 'Usar a planta' })).toBeInTheDocument();
    expect(screen.getByTestId('doc-card-codesys')).toHaveTextContent('CODESYS');
    expect(screen.getByTestId('doc-card-problemas')).toHaveTextContent('Solução de problemas');
  });

  it('um guia: navegação com o atual marcado, sumário, anterior e próximo', () => {
    render(<DocsPage path="/docs/codesys" />);
    const nav = screen.getByRole('navigation', { name: 'Guias' });
    expect(within(nav).getAllByRole('link', { name: 'CODESYS' })[0]).toHaveAttribute(
      'aria-current',
      'page',
    );
    const toc = screen.getByRole('navigation', { name: 'Nesta página' });
    expect(within(toc).getByRole('link', { name: 'Instalar e ligar o soft-PLC' })).toHaveAttribute(
      'href',
      '#instalar-e-ligar-o-soft-plc',
    );
    expect(screen.getByRole('link', { name: /Anterior/ })).toHaveAttribute('href', '/docs/modbus');
    expect(screen.getByRole('link', { name: /Próximo/ })).toHaveAttribute('href', '/docs/openplc');
    // Link do texto para outro guia fica no site.
    const article = screen.getByTestId('doc');
    expect(
      within(article).getAllByRole('link', { name: 'Conectar um mestre Modbus' })[0],
    ).toHaveAttribute('href', '/docs/modbus');
  });

  it('a busca acha seções pelo título, sem acento', () => {
    render(<DocsPage path="/docs" />);
    fireEvent.change(screen.getAllByTestId('docs-search')[1] as HTMLElement, {
      target: { value: 'pareamento' },
    });
    const nav = screen.getAllByRole('list').find((l) => l.getAttribute('aria-live') === 'polite');
    expect(nav).toBeDefined();
    expect(nav?.textContent).toMatch(/pare/i);
  });

  it('guia que não existe', () => {
    render(<DocsPage path="/docs/nada" />);
    expect(screen.getByRole('heading', { name: 'Guia não encontrado' })).toBeInTheDocument();
  });
});

describe('documentação (T26): Markdown', () => {
  it('alerta do GitHub vira aviso com título; código ganha Copiar', () => {
    render(
      <Markdown
        tokens={lexer('> [!TIP]\n> Aceite só o **seu** IP.\n\n```python\nprint(1)\n```\n')}
      />,
    );
    expect(screen.getByText('Dica')).toBeInTheDocument();
    expect(screen.getByText('seu').tagName).toBe('STRONG');
    expect(screen.getByText('python')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Copiar' })).toBeInTheDocument();
  });

  it('não põe HTML do texto na página', () => {
    const { container } = render(<Markdown tokens={lexer('<script>alert(1)</script>\n\nTexto')} />);
    expect(container.querySelector('script')).toBeNull();
    expect(container).toHaveTextContent('Texto');
  });
});
