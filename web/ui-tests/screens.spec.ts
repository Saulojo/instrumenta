import { expect, test, type Page } from '@playwright/test';
import { activityId, classes, classId, live, studentClass, teacherClass } from './classes.fixtures';
import {
  compareScreenshots,
  expectAccessible,
  fixedNow,
  memberSession,
  mockServer,
  plantPath,
  reviewShot,
  settle,
  sharing,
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

/** Plantas da conta de exemplo: uma com mestre, uma pausada e duas hibernando. */
const plants = [
  ['p-1', 'Bancada 3 · PID de nível', 'running', 40, ['200.18.4.42']],
  ['p-2', 'Ensaio de degrau na carga', 'paused', 300, []],
  ['p-3', 'Caldeira com tubulão', 'hibernated', 90_000, []],
  ['p-4', 'Três elementos (cópia)', 'hibernated', 400_000, []],
].map(([id, name, status, seconds, masters]) => ({
  id,
  name,
  status,
  masters,
  scenarioId: 'caldeira',
  noiseSeed: 101,
  createdUtc: ago(500_000),
  lastActivityUtc: ago(Number(seconds)),
  clientCount: 0,
  recording: true,
  modbusPort: 15001,
  saved: true,
  expiresUtc: null,
  mine: id !== 'p-2',
  people: id === 'p-1' ? 3 : id === 'p-2' ? 2 : 1,
  ownerName: id === 'p-2' ? 'Lucas Moreira' : null,
}));

const invites = [
  { id: 'i-1', plantName: 'Grupo do TCC', invitedBy: 'Lucas Moreira', expiresUtc: ahead(500_000) },
];

const present = {
  type: 'presence',
  people: [
    { accountId: memberSession.account.id, name: 'Ana Souza', you: true },
    { accountId: 'bia', name: 'Bia Lima', you: false },
  ],
};
const conflicts = {
  type: 'conflicts',
  conflicts: [
    {
      area: 'holding-register',
      address: 0,
      classicAddress: 40001,
      signal: 'FV-101_command',
      writers: ['200.18.4.42', '200.18.4.57'],
      sinceUtc: ago(12),
    },
  ],
};

const trials = [0, 1, 2].map((n) => ({
  id: `t-${n}`,
  startedUtc: ago(3600 * (n + 1)),
  endedUtc: n === 0 ? null : ago(3600 * n),
  startSeconds: [1820, 600, 0][n],
  durationSeconds: 600 + n * 310,
  sizeBytes: 480_000 + n * 250_000,
}));

const accountDetails = {
  ...memberSession.account,
  createdUtc: ago(500_000),
  hasPassword: true,
  logins: ['github'],
};

/** A planta de exemplo, salva na conta. */
function savedPlant(m: Messages): void {
  connected(m);
  Object.assign(m.welcome.plant, { name: 'Bancada 3 · PID de nível', saved: true });
  Object.assign(m.welcome, { remainingSeconds: null, previousPort: 15007 });
}

/** Planta de uma atividade, com a falha de LT-101 que o professor avisou (Etapa 12). */
function activityPlant(m: Messages): void {
  connected(m);
  Object.assign(m.welcome.plant, {
    name: 'Malha de nível LIC-101',
    saved: true,
    mine: false,
    people: 2,
    activity: {
      classId,
      className: teacherClass.name,
      activityId,
      group: 'Equipe 03',
      trialsLocked: true,
    },
  });
  Object.assign(m.welcome, { remainingSeconds: null });
  Object.assign(m.settings, { diagnosticsLocked: true });
  const level = m.welcome.outputs.findIndex((o) => o.name === 'LT-101');
  m.state.outputs[level] = -0.03;
}
const levelFault = (announced: boolean) => ({
  type: 'faults',
  faults: [
    { signal: 'LT-101', fault: 'openSensor', announced, sinceUtc: ago(240), author: 'Rita Campos' },
  ],
});
const liveApi = { [`/api/classes/${classId}`]: teacherClass };
const panelPath = `/classes/${classId}/activities/${activityId}/live`;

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
    name: 't27-sobre',
    path: '/about',
    themes: ['light', 'dark'],
    act: async (page) => {
      // Para a volta automática num passo certo e traz à vista os blocos que entram ao rolar.
      await page.getByRole('button', { name: 'A válvula age' }).click();
      for (const block of await page.locator('.about__reveal').all()) {
        await block.scrollIntoViewIfNeeded();
        await expect(block).toHaveClass(/about__reveal--seen/);
      }
      await expect(page.getByTestId('about-version')).toBeVisible();
      await page.evaluate(() => window.scrollTo(0, 0));
    },
  },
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
    name: 't13-entrar',
    path: '/login',
    themes: ['light', 'dark'],
    act: async (page) => {
      await expect(page.getByTestId('auth-submit')).toBeVisible();
    },
  },
  {
    name: 't13-criar-conta',
    path: '/login',
    act: async (page) => {
      await page.getByTestId('auth-sign-up').click();
      await expect(page.getByLabel('Nome de exibição')).toBeVisible();
    },
  },
  {
    name: 't14-minhas-plantas',
    path: '/plants',
    themes: ['light', 'dark'],
    mock: { session: memberSession, api: { '/api/plants': plants, '/api/invites': invites } },
    act: async (page) => {
      await page.getByTestId('plant-actions-p-1').click();
      // O menu inteiro à vista: nem a tabela nem a janela o cortam.
      await expect(page.getByRole('menuitem', { name: 'Excluir…' })).toBeInViewport({ ratio: 1 });
    },
  },
  {
    name: 't14-ensaios',
    path: '/plants',
    mock: {
      session: memberSession,
      api: { '/api/plants': plants, '/api/plants/p-1/trials': trials },
    },
    act: async (page) => {
      await page.getByTestId('plant-actions-p-1').click();
      await page.getByRole('menuitem', { name: 'Ensaios gravados…' }).click();
      await expect(page.getByTestId('trial')).toHaveCount(3);
    },
  },
  {
    name: 't15-compartilhar',
    path: plantPath,
    plant: true,
    themes: ['light', 'dark'],
    mock: {
      session: memberSession,
      edit: savedPlant,
      extra: [present],
      api: { '/sharing': sharing },
    },
    act: async (page) => {
      await page.getByTestId('share').click();
      await expect(page.getByTestId('share-person')).toHaveCount(3);
      await expect(page.getByTestId('share-code')).toHaveCount(2);
    },
  },
  {
    name: 't15-entrar-com-codigo',
    path: '/join#4K9T-TQ2H',
    mock: { session: memberSession },
    act: async (page) => {
      await expect(page.getByTestId('join-code')).toHaveValue('4K9T-TQ2H');
    },
  },
  {
    name: 't09-conflito',
    path: `${plantPath}#monitor`,
    plant: true,
    themes: ['light', 'dark'],
    mock: { session: memberSession, edit: savedPlant, extra: [present, conflicts] },
    act: async (page) => {
      await expect(page.getByTestId('write-conflict')).toBeVisible();
      await expect(page.getByTestId('present')).toHaveText('Na planta: você e Bia Lima');
    },
  },
  {
    name: 't16-turmas',
    path: '/classes',
    themes: ['light', 'dark'],
    mock: { session: memberSession, api: { '/api/classes': classes } },
    act: async (page) => {
      await expect(page.getByTestId('class-card')).toHaveCount(3);
    },
  },
  {
    name: 't17-turma-professor',
    path: `/classes/${classId}`,
    themes: ['light', 'dark'],
    mock: { session: memberSession, api: liveApi },
    act: async (page) => {
      await expect(page.getByTestId('activity')).toHaveCount(2);
    },
  },
  {
    name: 't17-alunos-e-equipes',
    path: `/classes/${classId}`,
    mock: { session: memberSession, api: liveApi },
    act: async (page) => {
      await page.getByTestId('section-students').click();
      await expect(page.getByTestId('student-row')).toHaveCount(5);
    },
  },
  {
    name: 't17-nova-atividade',
    path: `/classes/${classId}`,
    mock: { session: memberSession, api: liveApi },
    act: async (page) => {
      await page.getByTestId('new-activity').click();
      await page.getByTestId('activity-fault-signal').selectOption('LT-101');
      await expect(page.getByLabel('Avisar o aluno com um alarme')).toBeVisible();
    },
  },
  {
    name: 't17-turma-aluno',
    path: `/classes/${classId}`,
    mock: { session: memberSession, api: { [`/api/classes/${classId}`]: studentClass } },
    act: async (page) => {
      await expect(page.getByTestId('open-activity')).toBeVisible();
    },
  },
  {
    name: 't18-painel',
    path: panelPath,
    themes: ['light', 'dark'],
    mock: { session: memberSession, live },
    act: async (page) => {
      await expect(page.getByTestId('panel-tile')).toHaveCount(10);
    },
  },
  {
    name: 't19-injetar',
    path: panelPath,
    mock: { session: memberSession, live },
    act: async (page) => {
      await page.getByRole('button', { name: 'Injetar… na planta de Equipe 01' }).click();
      await expect(page.getByTestId('inject-dialog')).toBeVisible();
    },
  },
  {
    name: 't19-confirmar-em-todas',
    path: panelPath,
    mock: { session: memberSession, live },
    act: async (page) => {
      await page.getByTestId('inject-all').click();
      await page.getByRole('button', { name: 'Injetar em todas…' }).last().click();
      await expect(page.getByTestId('inject-confirm')).toContainText('2 plantas fechadas');
    },
  },
  {
    name: 'e09-professor-observando',
    path: plantPath,
    plant: true,
    themes: ['light', 'dark'],
    mock: {
      session: memberSession,
      edit: (m) => {
        activityPlant(m);
        Object.assign(m.welcome, { observer: true });
      },
      extra: [levelFault(false)],
    },
    act: async (page) => {
      await expect(page.getByTestId('observer-notice')).toContainText('LT-101 (sensor aberto)');
      await expect(page.getByTestId('pause')).toBeDisabled();
    },
  },
  {
    name: 'e10-falha-avisada',
    path: plantPath,
    plant: true,
    mock: {
      session: memberSession,
      edit: (m) => {
        activityPlant(m);
        Object.assign(m.alarms, {
          active: [{ signal: 'fault:LT-101', sinceTime: 26, sinceUtc: ago(240), priority: 2 }],
        });
      },
      extra: [levelFault(true)],
    },
    act: async (page) => {
      await expect(page.getByTestId('tag-LT-101')).toHaveAttribute('data-state', 'fault');
    },
  },
  {
    name: 'e06-atividade-encerrada',
    path: plantPath,
    mock: { session: memberSession, refuse: 'activity-closed' },
    act: async (page) => {
      await expect(
        page.getByRole('heading', { name: 'A atividade não está aberta' }),
      ).toBeVisible();
    },
  },
  {
    name: 'conta',
    path: '/account',
    themes: ['light', 'dark'],
    mock: { session: memberSession, api: { '/api/account': accountDetails } },
    act: async (page) => {
      await expect(page.getByTestId('export-account')).toBeVisible();
    },
  },
  {
    name: 't06-planta-salva',
    path: plantPath,
    plant: true,
    mock: { session: memberSession, edit: savedPlant },
    act: async (page) => {
      await expect(page.getByTestId('port-changed')).toBeVisible();
      await page.getByTestId('plant-menu').click();
      await expect(page.getByRole('menuitem', { name: 'Renomear planta…' })).toBeVisible();
    },
  },
  {
    name: 'e08-visitante-perto-do-fim',
    path: plantPath,
    plant: true,
    mock: {
      edit: (m) => {
        connected(m);
        Object.assign(m.welcome, { remainingSeconds: 570 });
      },
    },
    act: async (page) => {
      await expect(page.getByTestId('visitor-ending')).toBeVisible();
    },
  },
  {
    name: 'e08-tempo-esgotado',
    path: plantPath,
    mock: { refuse: 'visitor-time-over' },
    act: async (page) => {
      await expect(page.getByTestId('socket-error')).toBeVisible();
    },
  },
  {
    name: 'e06-sem-acesso',
    path: plantPath,
    mock: { session: memberSession, refuse: 'access-removed' },
    act: async (page) => {
      await expect(
        page.getByRole('heading', { name: 'Você não tem mais acesso a esta planta' }),
      ).toBeVisible();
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
