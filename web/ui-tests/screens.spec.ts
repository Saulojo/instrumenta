import { expect, test, type Page } from '@playwright/test';
import {
  compareScreenshots,
  expectAccessible,
  fixedNow,
  mockServer,
  plantPath,
  reviewShot,
  settle,
  useTheme,
  type Messages,
  type MockOptions,
  type Theme,
} from './harness';

/**
 * Etapa D2, parte G: cada tela do mapa (T01–T11, T23–T25) e os estados E01–E06, com dados fixos. Em cada uma,
 * o axe sem violações graves e, no Linux do CI, a captura comparada com a de referência.
 */

const ago = (seconds: number) => new Date(fixedNow.getTime() - seconds * 1000).toISOString();
const ahead = (seconds: number) => new Date(fixedNow.getTime() + seconds * 1000).toISOString();

/** Mestre 200.18.4.42 pareado e conectado. */
function connected(m: Messages): void {
  Object.assign(m.modbus, {
    authorizedMasters: ['200.18.4.42'],
    connections: [
      { id: 1, address: '200.18.4.42', port: 50109, connectedUtc: ago(25), authorized: true },
    ],
    requestsPerSecond: 20,
    requests: 18422,
  });
}

/** Watchdog disparado (prioridade 1), LSHH-101 (prioridade 2) e LT-101 forçado (E03, E04). */
function abnormal(m: Messages): void {
  connected(m);
  Object.assign(m.alarms, {
    active: [
      { signal: 'watchdog', sinceTime: 28.2, sinceUtc: ago(2), priority: 1 },
      { signal: 'LSHH-101', sinceTime: 26.9, sinceUtc: ago(3), priority: 2 },
    ],
  });
  Object.assign(m.forced, { inputs: [{ area: 'input-register', signal: 'LT-101', value: 1 }] });
  // O monitor diz o mesmo: LT-101 forçado e o watchdog disparado.
  const row = (area: string, signal: string, kind: string) =>
    m.monitorLayout.points.findIndex(
      (p) => p.area === area && p.signal === signal && p.kind === kind,
    );
  const level = row('input-register', 'LT-101', 'analog');
  const watchdog = row('discrete-input', 'watchdog', 'watchdog-status');
  Object.assign(m.monitor, { forced: [level] });
  const offset = (index: number) =>
    m.monitorLayout.points.slice(0, index).reduce((sum, p) => sum + p.length, 0);
  m.monitor.values[level] = 1;
  m.monitor.raw[offset(level)] = 23040; // 1,0 m em 0–1,2 m no formato 0–27648
  m.monitor.values[watchdog] = 1;
  m.monitor.raw[offset(watchdog)] = 1;
}

function pending(m: Messages): void {
  Object.assign(m.modbus, {
    pendingRequests: [
      {
        id: 'p-1',
        address: '200.18.4.42',
        requestedUtc: ago(7),
        expiresUtc: ahead(53),
        waitingConnections: 1,
      },
    ],
  });
}

function paused(m: Messages): void {
  connected(m);
  Object.assign(m.state, { status: 'paused' });
}

function withLog(m: Messages): void {
  connected(m);
  const entry = (id: number, kind: string, args: Record<string, string>, count = 1) => ({
    id,
    sequence: id,
    kind,
    firstUtc: ago(30 - id),
    timeUtc: ago(30 - id),
    count,
    arguments: Object.entries(args).map(([name, value]) => ({ name, value })),
  });
  Object.assign(m.log, {
    entries: [
      entry(1, 'pairing-requested', { address: '200.18.4.42' }),
      entry(2, 'pairing-accepted', { address: '200.18.4.42', author: '::1' }),
      entry(3, 'connection-authorized', { address: '200.18.4.42', port: '50109' }),
      entry(4, 'modbus-exception', { address: '200.18.4.42', function: '3', code: '2' }, 4),
      entry(5, 'setting-changed', {
        setting: 'format',
        old: 'counts27648',
        new: 'counts10000',
        author: '::1',
      }),
    ],
  });
}

interface Screen {
  name: string;
  path: string;
  themes?: readonly Theme[];
  mock?: MockOptions;
  /** O que fazer na tela antes de olhar (abrir menu, diálogo…). */
  act?: (page: Page) => Promise<void>;
  /** É uma tela da planta (espera a conexão). */
  plant?: boolean;
}

const screens: readonly Screen[] = [
  { name: 't01-inicio', path: '/', themes: ['light', 'dark'] },
  { name: 't03-cenarios', path: '/scenarios' },
  {
    name: 't26-documentacao',
    path: '/docs',
    act: async (page) => {
      await expect(page.getByTestId('doc-card-primeiros-passos')).toBeVisible();
    },
  },
  {
    name: 't26-guia',
    path: '/docs/modbus',
    themes: ['light', 'dark'],
    act: async (page) => {
      await expect(page.getByTestId('doc')).toBeVisible();
    },
  },
  {
    name: 't04-criar-planta',
    path: '/scenarios',
    act: async (page) => {
      await page.getByTestId('open-caldeira').click();
      await expect(page.getByRole('dialog', { name: 'Abrir planta' })).toBeVisible();
    },
  },
  { name: 't06-e01-sem-mestre', path: plantPath, plant: true, themes: ['light', 'dark'] },
  {
    name: 't06-e03-e04-alarmes-e-forcado',
    path: plantPath,
    plant: true,
    themes: ['light', 'dark'],
    mock: { edit: abnormal },
  },
  {
    name: 't07-detalhe-do-instrumento',
    path: plantPath,
    plant: true,
    mock: { edit: abnormal },
    act: async (page) => {
      await page.getByTestId('tag-LT-101').click();
      await expect(page.getByTestId('faceplate')).toBeVisible();
    },
  },
  {
    name: 't05b-pareamento',
    path: plantPath,
    plant: true,
    mock: { edit: pending },
    act: async (page) => {
      await expect(page.getByTestId('pairing-dialog')).toBeVisible();
    },
  },
  {
    name: 't23-nova-aba',
    path: plantPath,
    plant: true,
    mock: { edit: connected },
    act: async (page) => {
      await page.getByTestId('new-tab').click();
      await expect(page.getByRole('dialog', { name: 'Abrir em nova aba' })).toBeVisible();
    },
  },
  {
    name: 't24-menu-da-planta',
    path: plantPath,
    plant: true,
    mock: { edit: connected },
    act: async (page) => {
      await page.getByTestId('plant-menu').click();
      await expect(page.getByRole('menu', { name: 'Menu da planta' })).toBeVisible();
    },
  },
  { name: 'e05-pausada', path: plantPath, plant: true, mock: { edit: paused } },
  { name: 't05-conexao', path: `${plantPath}#connection`, plant: true, mock: { edit: connected } },
  {
    name: 't08-configuracoes',
    path: `${plantPath}#settings`,
    plant: true,
    mock: { edit: connected },
    act: async (page) => {
      await page.getByTestId('settings-format-float32').check();
    },
  },
  {
    name: 't09-monitor',
    path: `${plantPath}#monitor`,
    plant: true,
    themes: ['light', 'dark'],
    mock: { edit: abnormal },
    act: async (page) => {
      await page
        .getByTestId('monitor-input-register-LT-101-analog')
        .getByTestId('row-actions-LT-101')
        .click();
      await expect(page.getByRole('menuitem', { name: 'Forçar valor…' })).toBeVisible();
    },
  },
  { name: 't10-log', path: `${plantPath}#log`, plant: true, mock: { edit: withLog } },
  {
    name: 't25-graficos',
    path: `${plantPath}#trends`,
    plant: true,
    themes: ['light', 'dark'],
    mock: { edit: connected },
  },
  {
    name: 't11-mapa-de-io',
    path: `${plantPath}/io-map`,
    act: async (page) => {
      await expect(page.getByTestId('io-map-row').first()).toBeVisible();
    },
  },
  {
    name: 'e06-versao-incompativel',
    path: plantPath,
    mock: { refuse: 'incompatible' },
    act: async (page) => {
      await expect(page.getByRole('heading', { name: 'O site foi atualizado' })).toBeVisible();
    },
  },
  {
    name: 'e06-planta-encerrada',
    path: plantPath,
    mock: { refuse: 'ended' },
    act: async (page) => {
      await expect(
        page.getByRole('heading', { name: 'Esta planta não existe mais' }),
      ).toBeVisible();
    },
  },
];

for (const screen of screens) {
  for (const theme of screen.themes ?? ['light']) {
    const name = `${screen.name}-${theme === 'light' ? 'claro' : 'escuro'}`;
    test(name, async ({ page }, testInfo) => {
      await useTheme(page, theme);
      await mockServer(page, screen.mock);
      await page.goto(screen.path);
      if (screen.plant) {
        await expect(page.getByTestId('connection-status')).toHaveAttribute(
          'data-status',
          'connected',
        );
        await expect(page.getByTestId('simulated-time')).toBeVisible();
      } else if (!screen.act) {
        await expect(page.getByTestId('health-version')).toBeVisible();
      }
      await screen.act?.(page);
      await settle(page);

      await expectAccessible(page, testInfo, name);
      await reviewShot(page, name);
      if (compareScreenshots) {
        await expect(page).toHaveScreenshot(`${name}.png`, { fullPage: true });
      }
    });
  }
}
