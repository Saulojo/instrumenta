import { fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { docs, findDoc, headingSlug, resolveLink } from './content';
import DocsPage, { docSlugFromPath } from './DocsPage';
import { Markdown } from './Markdown';
import { lexer } from 'marked';

afterEach(() => window.history.replaceState(null, '', '/'));

describe('documentação (T26): conteúdo', () => {
  it('lê os guias de docs/guias na ordem da navegação, com título e seções', () => {
    expect(docs.map((d) => d.slug)).toEqual([
      'modbus',
      'codesys',
      'openplc',
      'tia-portal',
      'python',
      'com0com',
    ]);
    const codesys = findDoc('codesys');
    expect(codesys?.title).toBe('Mestre Modbus no CODESYS (Modbus TCP Client)');
    expect(codesys?.headings.some((h) => h.slug === '1-instalar-e-ligar-o-soft-plc')).toBe(true);
    expect(codesys?.summary).toMatch(/^Guia testado na Etapa 6/);
  });

  it('âncoras como as do GitHub', () => {
    expect(headingSlug('1. Instalar e ligar o soft-PLC')).toBe('1-instalar-e-ligar-o-soft-plc');
    expect(headingSlug('Python (`pymodbus`)')).toBe('python-pymodbus');
  });

  it('link para outro guia fica no site; para outro arquivo, vai ao GitHub', () => {
    expect(resolveLink('modbus.md')).toEqual({ href: '/docs/modbus', internal: true });
    expect(resolveLink('modbus.md#2-parear')).toEqual({
      href: '/docs/modbus#2-parear',
      internal: true,
    });
    expect(resolveLink('../../tools/codesys/PLC_PRG.st').href).toBe(
      'https://github.com/Saulojo/industrialsim-web/blob/main/tools/codesys/PLC_PRG.st',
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
  it('a página inicial mostra os grupos e um cartão por guia, com a situação', () => {
    render(<DocsPage path="/docs" />);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
      'Documentação do IndustrialSim Web',
    );
    expect(screen.getByRole('heading', { name: 'Conectar o mestre' })).toBeInTheDocument();
    expect(screen.getByTestId('doc-card-openplc')).toHaveTextContent('Não testado');
    expect(screen.getByTestId('doc-card-codesys')).toHaveTextContent('Testado');
  });

  it('um guia: navegação com o atual marcado, sumário, anterior e próximo', () => {
    render(<DocsPage path="/docs/codesys" />);
    const nav = screen.getByRole('navigation', { name: 'Guias' });
    expect(within(nav).getAllByRole('link', { name: 'CODESYS' })[0]).toHaveAttribute(
      'aria-current',
      'page',
    );
    const toc = screen.getByRole('navigation', { name: 'Nesta página' });
    expect(
      within(toc).getByRole('link', { name: '1. Instalar e ligar o soft-PLC' }),
    ).toHaveAttribute('href', '#1-instalar-e-ligar-o-soft-plc');
    expect(screen.getByRole('link', { name: /Anterior/ })).toHaveAttribute('href', '/docs/modbus');
    expect(screen.getByRole('link', { name: /Próximo/ })).toHaveAttribute('href', '/docs/openplc');
    // Link do texto para outro guia fica no site.
    const article = screen.getByTestId('doc');
    expect(
      within(article).getAllByRole('link', { name: 'Conectar um mestre Modbus à planta' })[0],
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
