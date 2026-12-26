// Testes dos arquivos do logotipo (D61): node --test tools/design/
// Conferem que cada versão usa só as cores dos tokens do seu tema (o contraste delas é o dos pares de
// tokens.json, conferido por contraste.mjs), que o favicon do site é o mesmo de docs/design/logo e que os SVGs
// não têm o que quebra a leitura como XML (o navegador recusa um <img> com SVG mal formado).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const root = new URL('../../', import.meta.url);
const read = (path) => readFileSync(new URL(path, root), 'utf8');
const tokens = JSON.parse(read('docs/design/tokens.json'));

const colorsOf = (svg) =>
  new Set([...svg.matchAll(/#[0-9a-f]{6}\b/gi)].map((match) => match[0].toUpperCase()));
const themeColors = (theme, keys) => new Set(keys.map((key) => tokens.color[theme][key].toUpperCase()));

const versions = [
  { file: 'simbolo.svg', theme: 'light', keys: ['text', 'accent'] },
  { file: 'simbolo-36.svg', theme: 'light', keys: ['text', 'accent'] },
  { file: 'simbolo-escuro.svg', theme: 'dark', keys: ['text', 'accent'] },
  { file: 'simbolo-mono.svg', theme: 'light', keys: ['text'] },
  { file: 'logo.svg', theme: 'light', keys: ['text', 'accent'] },
  { file: 'logo-escuro.svg', theme: 'dark', keys: ['text', 'accent'] },
  { file: 'logo-mono.svg', theme: 'light', keys: ['text'] },
];

for (const { file, theme, keys } of versions) {
  test(`${file}: só as cores ${keys.join(' e ')} do tema ${theme}`, () => {
    assert.deepEqual(colorsOf(read(`docs/design/logo/${file}`)), themeColors(theme, keys));
  });
}

test('favicon: cores de texto e destaque dos dois temas, e o do site igual ao de docs/design/logo', () => {
  const favicon = read('docs/design/logo/favicon.svg');
  assert.deepEqual(
    colorsOf(favicon),
    new Set([...themeColors('light', ['text', 'accent']), ...themeColors('dark', ['text', 'accent'])]),
  );
  assert.match(favicon, /prefers-color-scheme: dark/);
  assert.equal(read('web/public/favicon.svg'), favicon);
});

test('SVGs bem formados: sem "--" dentro de comentário e com o nome Instrumenta', () => {
  for (const file of ['favicon.svg', ...versions.map((version) => version.file)]) {
    const svg = read(`docs/design/logo/${file}`);
    for (const [, body] of svg.matchAll(/<!--([\s\S]*?)-->/g)) {
      assert.ok(!body.includes('--'), `${file}: comentário com "--"`);
    }
    assert.ok(svg.trimStart().startsWith('<svg xmlns="http://www.w3.org/2000/svg"'), file);
    if (file !== 'favicon.svg') {
      assert.match(svg, /<title id="t">Instrumenta<\/title>/, file);
    }
  }
});

test('o logotipo com o nome não depende de fonte: nome em curvas, sem <text>', () => {
  for (const file of ['logo.svg', 'logo-escuro.svg', 'logo-mono.svg']) {
    assert.doesNotMatch(read(`docs/design/logo/${file}`), /<text/, file);
  }
});

test('o símbolo do cabeçalho (Logo.tsx) tem a geometria de simbolo-36.svg', () => {
  const svg = read('docs/design/logo/simbolo-36.svg');
  const tsx = read('web/src/ui/shell/Logo.tsx');
  const paths = (text) => [...text.matchAll(/\bd="([^"]+)"/g)].map((match) => match[1]);
  assert.deepEqual(paths(tsx), paths(svg));
  const rect = svg.match(/<rect ([^>]*)\/>/)[1];
  for (const attr of ['x', 'y', 'width', 'height', 'rx']) {
    const value = rect.match(new RegExp(`\\b${attr}="([^"]+)"`))[1];
    assert.match(tsx, new RegExp(`\\b${attr}="${value}"`), `rect ${attr}`);
  }
  for (const width of [...svg.matchAll(/stroke-width="([^"]+)"/g)].map((match) => match[1])) {
    assert.match(tsx, new RegExp(`strokeWidth=\\{${width}\\}`), `traço de ${width}`);
  }
  assert.match(tsx, /width="36" height="36" viewBox="0 0 36 36"/);
});
