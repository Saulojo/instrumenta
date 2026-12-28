import { fileURLToPath } from 'node:url';
import { defineConfig, devices } from '@playwright/test';

/**
 * Testes de ponta a ponta (Etapa 7): o servidor .NET de verdade, servindo o build do web (rode `npm run build`
 * antes), com o laço de tempo real, o Modbus, o WebSocket e as contas (precisa do PostgreSQL instalado). Porta e faixa Modbus próprias, para não colidir
 * com um servidor de desenvolvimento aberto.
 */
/**
 * Lugar deste processo, para rodar vários arquivos ao mesmo tempo, cada um com o seu servidor, banco, portas e pastas
 * (`npm run e2e` usa 0, 1 e 2, um por arquivo).
 */
const slot = Number(process.env.E2E_SLOT ?? 0);
const port = 5180 + 10 * slot;
const databasePort = port + 1;
const outputDir = fileURLToPath(new URL(`./test-results/e2e-${slot}`, import.meta.url));
export const recordingsDir = fileURLToPath(
  new URL(`./test-results/server-${slot}/recordings`, import.meta.url),
);
/** Os e-mails que o servidor "mandou", um arquivo .eml cada. */
export const mailDir = fileURLToPath(
  new URL(`./test-results/server-${slot}/mail`, import.meta.url),
);

export default defineConfig({
  testDir: './e2e',
  outputDir,
  timeout: 120_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI
    ? [['list'], ['html', { open: 'never', outputFolder: `playwright-report/e2e-${slot}` }]]
    : 'list',
  use: {
    baseURL: `http://127.0.0.1:${port}`,
    locale: 'pt-BR',
    trace: 'retain-on-failure',
  },
  projects: [
    {
      name: 'chromium',
      use: {
        ...devices['Desktop Chrome'],
        locale: 'pt-BR',
        // E2E_GPU=1: com a placa de vídeo, para medir a cena 3D como quem usa o site a vê. O padrão
        // desenha pela CPU, como no CI.
        ...(process.env.E2E_GPU && {
          viewport: { width: 1920, height: 1080 },
          launchOptions: { args: ['--ignore-gpu-blocklist', '--enable-gpu', '--use-angle=d3d11'] },
        }),
      },
    },
  ],
  webServer: {
    // O servidor e um PostgreSQL só destes testes (Etapa 10).
    command: `node e2e/server.mjs ${port} ${databasePort} "${mailDir}"`,
    url: `http://127.0.0.1:${port}/api/health`,
    timeout: 240_000,
    reuseExistingServer: false,
    stdout: 'ignore',
    env: {
      ASPNETCORE_ENVIRONMENT: 'Production',
      Simulation__Modbus__PortRangeStart: String(15500 + 100 * slot),
      Simulation__Modbus__PortRangeEnd: String(15599 + 100 * slot),
      Simulation__Instances__RecordingDirectory: recordingsDir,
    },
  },
});
