// @vitest-environment node
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { tokens } from '../src/design/tokens';

// D48: os tokens vêm de docs/design/tokens.json. O stylelint obriga var(--…), mas não confere se a variável
// existe; este teste pega um nome antigo ou digitado errado, que o navegador ignoraria em silêncio.
const srcDir = fileURLToPath(new URL('../src', import.meta.url));
const tokensCss = readFileSync(join(srcDir, 'design/tokens.css'), 'utf8');

function sourceFiles(): string[] {
  return readdirSync(srcDir, { recursive: true, encoding: 'utf8' })
    .filter((file) => /\.(css|ts|tsx)$/.test(file))
    .filter((file) => !file.replaceAll('\\', '/').startsWith('design/tokens.'))
    .map((file) => join(srcDir, file));
}

function defined(css: string): Set<string> {
  return new Set([...css.matchAll(/(--[a-z0-9-]+)\s*:/g)].map((m) => m[1] ?? ''));
}

/** Variáveis definidas pela prop style no código (chave entre aspas, ex.: { '--pos': '42%' }). */
function definedInCode(code: string): Set<string> {
  return new Set([...code.matchAll(/'(--[a-z0-9-]+)'\s*:/g)].map((m) => m[1] ?? ''));
}

describe('tokens de design', () => {
  it('toda variável usada em web/src existe nos tokens ou é definida no próprio código', () => {
    const files = sourceFiles();
    const known = new Set(defined(tokensCss));
    for (const file of files) {
      const text = readFileSync(file, 'utf8');
      (file.endsWith('.css') ? defined(text) : definedInCode(text)).forEach((name) =>
        known.add(name),
      );
    }
    const unknown = files.flatMap((file) =>
      [...readFileSync(file, 'utf8').matchAll(/var\((--[a-z0-9-]+)/g)]
        .map((m) => m[1] ?? '')
        .filter((name) => !known.has(name))
        .map((name) => `${name} em ${file.slice(srcDir.length + 1)}`),
    );
    expect(unknown).toEqual([]);
  });

  it('o favicon servido é o do guia de identidade (docs/design/logo)', () => {
    const served = readFileSync(join(srcDir, '../public/favicon.svg'), 'utf8');
    const guide = readFileSync(join(srcDir, '../../docs/design/logo/favicon.svg'), 'utf8');
    expect(served).toBe(guide);
  });

  it('os temas claro e escuro têm as mesmas cores', () => {
    expect(Object.keys(tokens.color.dark)).toEqual(Object.keys(tokens.color.light));
  });

  it('cada cor do tokens.ts está no tokens.css como --color-<chave>', () => {
    for (const key of Object.keys(tokens.color.light)) {
      expect(tokensCss).toContain(`--color-${key}:`);
    }
  });
});
