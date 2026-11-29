import { defineConfig, devices } from '@playwright/test';

/**
 * Telas com dados fixos (Etapa D2, parte G): acessibilidade (axe) e regressão visual, sem o servidor .NET. O
 * site e o catálogo saem dos builds (`npm run build` e `npm run build:catalog` antes) servidos pelo
 * `vite preview`; a API e o WebSocket são trocados no navegador por respostas gravadas (ui-tests/fixtures).
 *
 * As capturas de referência são do Linux, no contêiner oficial do Playwright desta versão
 * (mcr.microsoft.com/playwright:v1.65.1-noble), o mesmo do CI; noutros sistemas, só o axe roda. Para
 * atualizá-las, rode o workflow "Capturas de referência" e confira a diferença antes de juntar.
 */
export default defineConfig({
  testDir: './ui-tests',
  snapshotPathTemplate: '{testDir}/__screenshots__/{arg}{ext}',
  timeout: 60_000,
  fullyParallel: true,
  retries: 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  expect: {
    timeout: 10_000,
    toHaveScreenshot: { maxDiffPixelRatio: 0.002, animations: 'disabled', caret: 'hide' },
  },
  use: {
    ...devices['Desktop Chrome'],
    baseURL: 'http://127.0.0.1:4173',
    viewport: { width: 1440, height: 1000 },
    deviceScaleFactor: 1,
    locale: 'pt-BR',
    timezoneId: 'America/Sao_Paulo',
    trace: 'retain-on-failure',
  },
  webServer: [
    {
      command: 'npx vite preview --host 127.0.0.1 --port 4173 --strictPort',
      url: 'http://127.0.0.1:4173',
      reuseExistingServer: !process.env.CI,
    },
    {
      command: 'npx vite preview --mode catalog --host 127.0.0.1 --port 4174 --strictPort',
      url: 'http://127.0.0.1:4174/catalog.html',
      reuseExistingServer: !process.env.CI,
    },
  ],
});
