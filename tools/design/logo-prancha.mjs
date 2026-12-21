// Renderiza o favicon em 16 e 32 px (densidade 1, como numa aba) nos temas claro e escuro e monta uma prancha
// ampliada 8x sem suavização, para conferir a legibilidade (D61).
// Uso: node tools/design/logo-prancha.mjs docs/design/logo prancha.png (com o npm ci do web feito)
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const require = createRequire(new URL('../../web/package.json', import.meta.url));
const { chromium } = require('@playwright/test');

const [dir, output] = process.argv.slice(2);
const favicon = readFileSync(join(dir, 'favicon.svg'), 'utf8');
const symbol = (theme) => readFileSync(join(dir, theme === 'dark' ? 'simbolo-escuro.svg' : 'simbolo.svg'), 'utf8');
const logo = (theme) => readFileSync(join(dir, theme === 'dark' ? 'logo-escuro.svg' : 'logo.svg'), 'utf8');
const uri = (svg) => `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`;

const browser = await chromium.launch();
const shots = [];
for (const theme of ['light', 'dark']) {
  const page = await browser.newPage({ deviceScaleFactor: 1, colorScheme: theme });
  // fundos de aba do Chrome (claro e escuro) e do site (--color-bg)
  const bgs = theme === 'light' ? ['#FFFFFF', '#DEE1E6', '#E9EBED'] : ['#35363A', '#202124', '#121518'];
  await page.setContent(`<body style="margin:0">${bgs
    .map(
      (bg, i) => `<div id="b${i}" style="display:inline-flex;gap:8px;align-items:center;padding:8px;background:${bg}">
        <img src="${uri(favicon)}" width="16" height="16"><img src="${uri(favicon)}" width="32" height="32">
        <img src="${uri(symbol(theme))}" width="16" height="16"><img src="${uri(symbol(theme))}" width="24" height="24">
      </div>`,
    )
    .join('')}</body>`);
  for (let i = 0; i < bgs.length; i++) {
    shots.push({ theme, bg: bgs[i], png: (await page.locator(`#b${i}`).screenshot()).toString('base64') });
  }
  await page.close();
}

const sheet = await browser.newPage({ deviceScaleFactor: 1 });
await sheet.setContent(`<body style="margin:0;font:14px sans-serif;background:#888;padding:16px">
  <p style="margin:0 0 8px">Favicon 16 e 32 px e símbolo completo 16 e 24 px, densidade 1, ampliados 8x (pixelated)</p>
  ${shots
    .map(
      (s) => `<div style="margin:8px 0"><div>${s.theme} · fundo ${s.bg}</div>
      <img src="data:image/png;base64,${s.png}" style="image-rendering:pixelated;zoom:8"></div>`,
    )
    .join('')}
  <div style="display:flex;gap:16px;margin-top:16px">
    <div style="background:#FFFFFF;padding:16px"><img src="${uri(logo('light'))}" height="32"></div>
    <div style="background:#1C2024;padding:16px"><img src="${uri(logo('dark'))}" height="32"></div>
  </div></body>`);
writeFileSync(output, await sheet.screenshot({ fullPage: true }));
await browser.close();
console.log(output);
