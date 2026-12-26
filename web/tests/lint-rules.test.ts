// @vitest-environment node
import { fileURLToPath } from 'node:url';
import { ESLint } from 'eslint';
import stylelint from 'stylelint';
import { describe, expect, it, vi } from 'vitest';

// Garante que as regras de i18n (RNF11) e de tokens de design (D19) continuam valendo.
// O primeiro teste carrega o ESLint com todos os plugins: com a máquina ocupada, leva mais que os 5 s padrão.
vi.setConfig({ testTimeout: 60_000 });
const webRoot = fileURLToPath(new URL('..', import.meta.url));

async function eslintRules(code: string): Promise<string[]> {
  const eslint = new ESLint({ cwd: webRoot });
  const [result] = await eslint.lintText(code, { filePath: 'src/ui/LintFixture.tsx' });
  return (result?.messages ?? []).map((m) => m.ruleId ?? m.message);
}

async function eslintRestricted(
  code: string,
  filePath = 'src/ui/LintFixture.tsx',
): Promise<number> {
  const eslint = new ESLint({ cwd: webRoot });
  const [result] = await eslint.lintText(code, { filePath });
  return (result?.messages ?? []).filter((m) => m.ruleId === 'no-restricted-syntax').length;
}

async function stylelintRules(code: string): Promise<string[]> {
  const { results } = await stylelint.lint({
    code,
    codeFilename: `${webRoot}src/ui/fixture.css`,
    cwd: webRoot,
  });
  return (results[0]?.warnings ?? []).map((w) => w.rule);
}

describe('regra de texto fixo (i18next/no-literal-string)', () => {
  // Obs.: o plugin ignora strings em constantes com nome todo em maiúsculas (const X = ...),
  // por isso os exemplos usam nomes de componente normais.
  it('reprova texto fixo dentro do JSX', async () => {
    const rules = await eslintRules(
      'export function Fixture() {\n  return <p>Texto fixo</p>;\n}\n',
    );
    expect(rules).toContain('i18next/no-literal-string');
  });

  it('reprova texto fixo em atributo visível ao usuário', async () => {
    const rules = await eslintRules(
      'export function Fixture() {\n  return <button aria-label="Fechar" />;\n}\n',
    );
    expect(rules).toContain('i18next/no-literal-string');
  });

  it('aceita texto vindo de t() e atributos técnicos', async () => {
    const code = [
      "import { useTranslation } from 'react-i18next';",
      'export const Fixture = () => {',
      '  const { t } = useTranslation();',
      '  return <p className="panel__row" data-testid="x">{t(\'app.title\')}</p>;',
      '};',
      '',
    ].join('\n');
    expect(await eslintRules(code)).not.toContain('i18next/no-literal-string');
  });
});

describe('regra de tokens de design no código (ESLint, D48)', () => {
  const component = (jsx: string) => `export function Fixture() {\n  return ${jsx};\n}\n`;

  it('reprova cor fixa em atributo de SVG', async () => {
    expect(await eslintRestricted(component('<rect fill="#fff" />'))).toBeGreaterThan(0);
    expect(await eslintRestricted(component("<path stroke={'red'} />"))).toBe(1);
  });

  it('aceita none, currentColor, token e url(#id) em atributo de SVG', async () => {
    const svg =
      '<svg><path fill="none" stroke="currentColor" /><rect fill="var(--color-water)" /><rect fill="url(#hatch)" /></svg>';
    expect(await eslintRestricted(component(svg))).toBe(0);
  });

  it('reprova cor ou medida fixa na prop style e aceita token', async () => {
    expect(await eslintRestricted(component("<p style={{ padding: '12px' }} />"))).toBe(1);
    expect(await eslintRestricted(component('<p style={{ margin: 8 }} />'))).toBe(1);
    expect(await eslintRestricted(component("<p style={{ color: 'var(--color-text)' }} />"))).toBe(
      0,
    );
    expect(await eslintRestricted(component("<p style={{ width: '50%' }} />"))).toBe(0);
  });

  it('reprova cor escrita como texto em qualquer arquivo de src', async () => {
    const code = "export const danger = '#c8102e';\nexport const veil = 'rgb(0 0 0 / 40%)';\n";
    expect(await eslintRestricted(code, 'src/ui/colors.ts')).toBe(2);
    expect(await eslintRestricted("export const tab = '#process';\n", 'src/ui/tabs.ts')).toBe(0);
  });

  it('o tokens.ts gerado pode ter cores', async () => {
    expect(await eslintRestricted("export const c = '#fff';\n", 'src/design/tokens.ts')).toBe(0);
  });
});

describe('regra de tokens de design (stylelint)', () => {
  it('reprova cor fixa fora dos tokens', async () => {
    const rules = await stylelintRules('a {\n  color: #fff;\n}\n');
    expect(rules).toContain('scale-unlimited/declaration-strict-value');
  });

  it('reprova espaçamento fixo fora dos tokens', async () => {
    const rules = await stylelintRules('a {\n  padding: 12px;\n}\n');
    expect(rules).toContain('scale-unlimited/declaration-strict-value');
  });

  it('reprova espessura fixa em borda, contorno e traço (abreviações expandidas)', async () => {
    for (const css of [
      'a {\n  border: 1px solid var(--color-border);\n}\n',
      'a {\n  border-top: 2px solid var(--color-border);\n}\n',
      'a {\n  outline: var(--line-width-focus) solid #f00;\n}\n',
      'a {\n  outline-offset: 2px;\n}\n',
      'a {\n  stroke-width: 3;\n}\n',
    ]) {
      expect(await stylelintRules(css), css).toContain('scale-unlimited/declaration-strict-value');
    }
  });

  it('aceita borda e contorno feitos de tokens', async () => {
    const css = [
      'a {',
      '  border: var(--line-width-border) solid var(--color-border);',
      '  outline: var(--line-width-focus) solid var(--color-focus);',
      '  outline-offset: var(--line-width-focus);',
      '  border-bottom: none;',
      '}',
      '',
    ].join('\n');
    expect(await stylelintRules(css)).toEqual([]);
  });

  it('movimento: reprova duração fixa e a forma abreviada; aceita os tokens --motion-*', async () => {
    expect(await stylelintRules('a {\n  transition-duration: 300ms;\n}\n')).toContain(
      'scale-unlimited/declaration-strict-value',
    );
    expect(await stylelintRules('a {\n  transition: color 0.2s;\n}\n')).toContain(
      'property-disallowed-list',
    );
    const css = [
      'a {',
      '  transition-property: color;',
      '  transition-duration: var(--motion-duration-fast);',
      '  transition-timing-function: var(--motion-easing-standard);',
      '}',
      '',
    ].join('\n');
    expect(await stylelintRules(css)).toEqual([]);
  });

  it('aceita valores vindos de tokens', async () => {
    const rules = await stylelintRules(
      'a {\n  color: var(--color-text);\n  padding: var(--space-2);\n}\n',
    );
    expect(rules).toEqual([]);
  });
});
