// Testes do gerador de tokens: node --test tools/design/
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { normalizeColor, paths, readTokens, renderCss, renderTs } from './tokens.mjs';

const tokens = readTokens();

test('normaliza o hexadecimal para minúsculas e forma curta', () => {
  assert.equal(normalizeColor('#FFFFFF'), '#fff');
  assert.equal(normalizeColor('#1C5A91'), '#1c5a91');
  assert.equal(normalizeColor('#E9EBED'), '#e9ebed');
  assert.equal(normalizeColor('rgb(0 0 0 / 40%)'), 'rgb(0 0 0 / 40%)');
});

test('cada cor vira --color-<chave> nos dois temas', () => {
  const css = renderCss(tokens);
  for (const theme of ['light', 'dark']) {
    for (const [key, value] of Object.entries(tokens.color[theme])) {
      assert.ok(
        css.includes(`--color-${key}: ${normalizeColor(value)};`),
        `--color-${key} do tema ${theme}`,
      );
    }
  }
});

test('as demais seções viram --<seção>-<chave>', () => {
  const css = renderCss(tokens);
  assert.ok(css.includes('--space-4: 1rem;'));
  assert.ok(css.includes('--font-size-value-lg: 2.5rem;'));
  assert.ok(css.includes('--font-weight-bold: 600;'));
  assert.ok(css.includes('--line-width-pipe: 3px;'));
  assert.ok(css.includes('--size-target-vr: 64px;'));
  assert.ok(css.includes("--font-family-mono: 'IBM Plex Mono'"));
});

test('o tema escuro vale pelo sistema e pela escolha explícita', () => {
  const css = renderCss(tokens);
  assert.ok(css.includes('@media (prefers-color-scheme: dark)'));
  assert.ok(css.includes(":root:not([data-theme='light'])"));
  assert.ok(css.includes("\n[data-theme='dark'] {"));
  assert.ok(css.includes(":root,\n[data-theme='light'] {"));
  assert.equal(css.split('--color-bg: #121518;').length - 1, 2);
});

test('recusa temas com cores diferentes', () => {
  const broken = structuredClone(tokens);
  delete broken.color.dark.bg;
  assert.throws(() => renderCss(broken), /bg \(falta no escuro\)/);
});

test('o TypeScript tem as mesmas cores do CSS', () => {
  const ts = renderTs(tokens);
  assert.ok(ts.includes("'alarm-1': '#c8102e',"));
  assert.ok(ts.includes("'target-vr': '64px',"));
  assert.ok(ts.includes('} as const;'));
});

test('web/src/design/tokens.css e tokens.ts estão em dia com o tokens.json', () => {
  assert.equal(readFileSync(paths.css, 'utf8'), renderCss(tokens), 'rode npm run tokens no web/');
  assert.equal(readFileSync(paths.ts, 'utf8'), renderTs(tokens), 'rode npm run tokens no web/');
});
