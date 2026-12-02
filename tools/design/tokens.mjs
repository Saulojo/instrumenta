#!/usr/bin/env node
/*
 * Gerador dos tokens de design (Etapa D2, D48).
 *
 * Lê docs/design/tokens.json e escreve:
 *   - web/src/design/tokens.css: variáveis CSS. Cada chave de "color" vira --color-<chave>, nos temas claro e
 *     escuro; as demais seções viram --<seção>-<chave> (ex.: space.4 → --space-4; font.family-base →
 *     --font-family-base; font-size.sm → --font-size-sm).
 *   - web/src/design/tokens.ts: os mesmos valores como objeto TypeScript, para o que não lê CSS (painéis do
 *     Babylon GUI nas Etapas 14 e 19).
 *
 * Tema: o claro é o padrão; o escuro vale com o sistema em modo escuro (salvo data-theme="light" no <html>)
 * ou com data-theme="dark".
 *
 * Uso:
 *   node tools/design/tokens.mjs           escreve os dois arquivos
 *   node tools/design/tokens.mjs --check   sai com código 1 se algum estiver desatualizado
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = fileURLToPath(new URL('.', import.meta.url));
export const paths = {
  tokens: resolve(here, '../../docs/design/tokens.json'),
  css: resolve(here, '../../web/src/design/tokens.css'),
  ts: resolve(here, '../../web/src/design/tokens.ts'),
};

/** Seções de tokens que não são cor, na ordem em que aparecem no CSS. */
export const scalarSections = [
  'font',
  'font-size',
  'space',
  'radius',
  'line-width',
  'size',
  'shadow',
  'motion',
];

/** Comentário de cada grupo no CSS (o stylelint só aceita linha em branco antes de um comentário). */
const sectionTitles = {
  font: 'Fontes: famílias, pesos e entrelinha',
  'font-size': 'Tamanhos de fonte',
  space: 'Espaçamentos (escala de 4 px)',
  radius: 'Raios',
  'line-width': 'Espessuras de traço (bordas, tubulações, tendências, foco)',
  size: 'Alvos de toque e clique (WCAG 2.5.8; VR)',
  shadow: 'Sombras',
  motion: 'Movimento: durações e curvas das transições (paradas com "reduzir movimento")',
};

const header = [
  'Gerado por tools/design/tokens.mjs a partir de docs/design/tokens.json. Não edite à mão:',
  'mude o tokens.json e rode `npm run tokens` (um teste confere que este arquivo está em dia).',
];

/**
 * Normaliza uma cor para o CSS: hexadecimal em minúsculas e na forma curta quando possível (#ffffff → #fff),
 * como pede o stylelint-config-standard; outras notações (rgb com transparência) ficam como estão.
 */
export function normalizeColor(value) {
  const text = String(value).trim();
  const match = /^#([0-9a-f]{6})$/i.exec(text);
  if (!match) {
    return text;
  }
  const hex = match[1].toLowerCase();
  const short = hex[0] === hex[1] && hex[2] === hex[3] && hex[4] === hex[5];
  return short ? `#${hex[0]}${hex[2]}${hex[4]}` : `#${hex}`;
}

function validate(tokens) {
  for (const section of scalarSections) {
    if (!tokens[section] || typeof tokens[section] !== 'object') {
      throw new Error(`tokens.json: falta a seção "${section}"`);
    }
  }
  const { light, dark } = tokens.color ?? {};
  if (!light || !dark) {
    throw new Error('tokens.json: "color" precisa dos temas "light" e "dark"');
  }
  const missing = [
    ...Object.keys(light).filter((k) => !(k in dark)).map((k) => `${k} (falta no escuro)`),
    ...Object.keys(dark).filter((k) => !(k in light)).map((k) => `${k} (falta no claro)`),
  ];
  if (missing.length > 0) {
    throw new Error(`tokens.json: os temas não têm as mesmas cores: ${missing.join(', ')}`);
  }
}

function colorLines(colors, indent) {
  return Object.entries(colors).map(([key, value]) => `${indent}--color-${key}: ${normalizeColor(value)};`);
}

/** Conteúdo de web/src/design/tokens.css. */
export function renderCss(tokens) {
  validate(tokens);
  const lines = ['/*', ...header.map((l) => ` * ${l}`), ' */', ':root {'];
  for (const [index, section] of scalarSections.entries()) {
    if (index > 0) {
      lines.push('');
    }
    lines.push(`  /* ${sectionTitles[section]} */`);
    for (const [key, value] of Object.entries(tokens[section])) {
      lines.push(`  --${section}-${key}: ${value};`);
    }
  }
  lines.push('}', '');
  lines.push(
    "/* Tema claro: o padrão, e o de qualquer trecho com data-theme='light' (ex.: o catálogo). */",
    ":root,\n[data-theme='light'] {",
    '  color-scheme: light;',
    '',
    '  /* Cores: tema claro */',
    ...colorLines(tokens.color.light, '  '),
    '}',
    '',
    "/* Tema escuro: segue o sistema, salvo escolha explícita do tema claro (data-theme='light'). */",
    '@media (prefers-color-scheme: dark) {',
    "  :root:not([data-theme='light']) {",
    '    color-scheme: dark;',
    '',
    '    /* Cores: tema escuro */',
    ...colorLines(tokens.color.dark, '    '),
    '  }',
    '}',
    '',
    "/* Tema escuro escolhido (data-theme='dark' no <html> ou num trecho), qualquer que seja o do sistema. */",
    "[data-theme='dark'] {",
    '  color-scheme: dark;',
    '',
    '  /* Cores: tema escuro */',
    ...colorLines(tokens.color.dark, '  '),
    '}',
    '',
  );
  return lines.join('\n');
}

function tsKey(key) {
  return /^[a-z_$][a-z0-9_$]*$/i.test(key) ? key : `'${key}'`;
}

function tsValue(value) {
  return typeof value === 'number' ? String(value) : `'${String(value).replaceAll("'", "\\'")}'`;
}

function tsObject(entries, indent) {
  return entries.map(([key, value]) => `${indent}${tsKey(key)}: ${tsValue(value)},`);
}

/** Conteúdo de web/src/design/tokens.ts. */
export function renderTs(tokens) {
  validate(tokens);
  const lines = [...header.map((l) => `// ${l}`), '', 'export const tokens = {'];
  for (const section of scalarSections) {
    lines.push(`  ${tsKey(section)}: {`, ...tsObject(Object.entries(tokens[section]), '    '), '  },');
  }
  lines.push('  color: {');
  for (const theme of ['light', 'dark']) {
    const colors = Object.entries(tokens.color[theme]).map(([k, v]) => [k, normalizeColor(v)]);
    lines.push(`    ${theme}: {`, ...tsObject(colors, '      '), '    },');
  }
  lines.push(
    '  },',
    '} as const;',
    '',
    'export type ThemeName = keyof typeof tokens.color;',
    'export type ColorToken = keyof typeof tokens.color.light;',
    '',
  );
  return lines.join('\n');
}

export function readTokens(path = paths.tokens) {
  return JSON.parse(readFileSync(path, 'utf8'));
}

function main(argv) {
  const tokens = readTokens();
  const outputs = [
    [paths.css, renderCss(tokens)],
    [paths.ts, renderTs(tokens)],
  ];
  if (argv.includes('--check')) {
    const stale = outputs.filter(([path, content]) => {
      try {
        return readFileSync(path, 'utf8') !== content;
      } catch {
        return true;
      }
    });
    for (const [path] of stale) {
      process.stderr.write(`Desatualizado: ${path} (rode npm run tokens no web/)\n`);
    }
    return stale.length === 0 ? 0 : 1;
  }
  for (const [path, content] of outputs) {
    writeFileSync(path, content, 'utf8');
    process.stdout.write(`Escrito: ${path}\n`);
  }
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  process.exitCode = main(process.argv.slice(2));
}
