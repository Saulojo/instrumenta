import AxeBuilder from '@axe-core/playwright';
import { expect, type Page, type TestInfo } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import fixture from './fixtures/caldeira.json' with { type: 'json' };

/**
 * Telas com dados fixos (Etapa D2, parte G): o servidor é trocado por respostas gravadas de uma planta de verdade
 * (`record-fixtures.mjs`), para o axe e as capturas verem sempre a mesma coisa. A física continua só no
 * servidor (D01): aqui não se calcula nada, só se repetem mensagens.
 */
export type Messages = typeof fixture.messages;
type Message = Messages[keyof Messages] | { type: string; [key: string]: unknown };

export const plantId = fixture.plant.id;
export const plantPath = `/plants/${plantId}`;

/** Hora fixa da página (prazo do pareamento, horários): 30 s depois da gravação da planta. */
export const fixedNow = new Date(Date.parse(fixture.plant.createdUtc) + 30_000);

/** Sessões de exemplo: visitante (padrão) e conta. */
export const visitorSession = {
  accounts: 'enabled',
  emailEnabled: true,
  providers: ['google', 'microsoft', 'github'],
  account: null as null | { id: string; email: string; displayName: string },
};
export const memberSession = {
  ...visitorSession,
  account: {
    id: '0d1c5a52-6a2b-4b0c-8f3e-6f1f0f3c9a10',
    email: 'ana@exemplo.org',
    displayName: 'Ana Souza',
  },
};

/** Compartilhamento de exemplo (T15): três pessoas, dois códigos e um convite por e-mail. */
const invite = (id: string, code: string | null, singleUse: boolean, hours: number | null) => ({
  id,
  code,
  email: code ? null : 'caio@exemplo.org',
  singleUse,
  createdBy: 'Ana Souza',
  createdUtc: new Date(fixedNow.getTime() - 600_000).toISOString(),
  expiresUtc:
    hours === null ? null : new Date(fixedNow.getTime() + hours * 3_600_000).toISOString(),
});
export const sharing = {
  mine: true,
  people: [
    { accountId: memberSession.account.id, name: 'Ana Souza', owner: true, you: true },
    { accountId: 'bia', name: 'Bia Lima', owner: false, you: false },
    { accountId: 'davi', name: 'Davi Nogueira', owner: false, you: false },
  ],
  invites: [
    invite('c-1', '4K9T-TQ2H', true, 24),
    invite('c-2', '7M3X-0PZR', false, null),
    invite('e-1', null, true, 168),
  ],
  maxPeople: 20,
};
export interface MockOptions {
  /** Quem usa o site; o padrão é um visitante. */
  session?: typeof visitorSession;
  /** Outras respostas da API: o caminho e o JSON. */
  api?: Record<string, unknown>;
  /** Quem está na planta e os conflitos entre mestres (Etapa 11), depois das mensagens gravadas. */
  extra?: Message[];
  /** Muda as mensagens antes de mandar (alarmes, forçados, pedido de pareamento…). */
  edit?: (messages: Messages) => void;
  /** Responde ao hello com `incompatible` ou com um erro fatal, em vez do welcome. */
  refuse?: 'incompatible' | 'ended' | 'visitor-time-over' | 'access-removed' | 'activity-closed';
  /** Mensagem do painel do professor (T18), repetida a cada segundo. */
  live?: { groups: { values: number[] }[] };
}

/** Troca a API e o WebSocket da planta por dados fixos. */
export async function mockServer(page: Page, options: MockOptions = {}): Promise<Messages> {
  const messages = structuredClone(fixture.messages);
  options.edit?.(messages);
  await page.clock.setFixedTime(fixedNow);
  await page.route('**/api/invites', (route) => route.fulfill({ json: [] }));
  await page.route('**/api/health', (route) => route.fulfill({ json: fixture.health }));
  await page.route('**/api/account/session', (route) =>
    route.fulfill({ json: options.session ?? visitorSession }),
  );
  for (const [path, json] of Object.entries(options.api ?? {})) {
    await page.route(`**${path}`, (route) => route.fulfill({ json }));
  }
  // Campos da Etapa 12, que as mensagens gravadas antes dela não têm.
  const scenarios = fixture.scenarios.map((s) => ({
    ...s,
    transmitters: ['LT-101', 'PT-101', 'FT-101', 'FT-102'],
    disturbances: fixture.messages.welcome.disturbances,
  }));
  await page.route('**/api/scenarios', (route) => route.fulfill({ json: scenarios }));
  await page.route('**/api/plants/*/io-map', (route) => route.fulfill({ json: fixture.ioMap }));
  await page.routeWebSocket(/\/activities\/.+\/live$/, (ws) => {
    // Um pouco de tendência, sempre a mesma, para os cartões não ficarem com a linha vazia.
    const { live } = options;
    if (!live) return;
    for (let n = 119; n >= 0; n--) {
      const wave = Math.sin(n / 7) * 0.02 * Math.min(1, n / 20);
      const groups = live.groups.map((g) => ({
        ...g,
        values: g.values.map((v) => v * (1 + wave)),
      }));
      ws.send(JSON.stringify({ ...live, groups }));
    }
    const timer = setInterval(() => ws.send(JSON.stringify(live)), 1000);
    ws.onClose(() => clearInterval(timer));
  });
  await page.routeWebSocket(/\/api\/plants\/.+\/ws$/, (ws) => {
    const send = (message: Message) => ws.send(JSON.stringify(message));
    let timer: ReturnType<typeof setInterval> | undefined;
    ws.onMessage((raw) => {
      const message = JSON.parse(String(raw)) as { type: string; enabled?: boolean };
      if (message.type === 'hello') {
        if (options.refuse === 'incompatible') {
          send({ type: 'incompatible', serverProtocolVersion: 8, clientProtocolVersion: 7 });
          ws.close();
          return;
        }
        if (options.refuse) {
          const code = options.refuse === 'ended' ? 'plant-not-found' : options.refuse;
          send({ type: 'error', code, fatal: true });
          ws.close();
          return;
        }
        for (const type of [
          'welcome',
          'history',
          'state',
          'alarms',
          'modbus',
          'settings',
          'forced',
          'log',
        ] as const) {
          send(messages[type]);
        }
        for (const message of options.extra ?? []) send(message);
        // O mesmo estado a cada segundo: a página não dá a conexão como morta (3 s sem mensagens).
        timer = setInterval(() => send(messages.state), 1000);
      } else if (message.type === 'subscribeMonitor' && message.enabled) {
        send(messages.monitorLayout);
        send(messages.monitor);
      }
    });
    ws.onClose(() => clearInterval(timer));
  });
  return messages;
}

/** Espera as fontes e o fim das animações de entrada antes de olhar a tela. */
export async function settle(page: Page): Promise<void> {
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  // Entradas de menus, diálogos e abas (parte H): olha a tela só depois de terminarem.
  await page.evaluate(() =>
    Promise.all(document.getAnimations().map((a) => a.finished.catch(() => undefined))),
  );
  await page.waitForFunction(() => [...document.images].every((image) => image.complete));
  await page.waitForTimeout(100);
}

export type Theme = 'light' | 'dark';

/** Escolhe o tema como a pessoa faria (preferência guardada), antes de abrir a página. */
export async function useTheme(page: Page, theme: Theme): Promise<void> {
  await page.emulateMedia({ colorScheme: theme });
  await page.addInitScript(
    (value) => window.localStorage.setItem('instrumenta:theme', value),
    theme,
  );
}

/**
 * Acessibilidade (critério da D2): o axe com as regras WCAG 2.0, 2.1 e 2.2 nível A e AA, sem violação grave
 * (impacto "serious" ou "critical"). As outras são anexadas ao relatório.
 */
export async function expectAccessible(
  page: Page,
  testInfo: TestInfo,
  name: string,
): Promise<void> {
  const result = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  await testInfo.attach(`axe-${name}.json`, {
    body: JSON.stringify(result.violations, null, 2),
    contentType: 'application/json',
  });
  const serious = result.violations
    .filter((v) => v.impact === 'serious' || v.impact === 'critical')
    .map((v) => `${v.id} (${v.impact}): ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`);
  expect(serious, `violações graves do axe em ${name}`).toEqual([]);
}

/** As capturas são comparadas só no Linux do CI (mesmo contêiner do Playwright; D2, decisão da parte G). */
export const compareScreenshots = process.platform === 'linux';

/** Guarda uma captura para a revisão lado a lado (REVIEW_DIR), em qualquer sistema. */
export async function reviewShot(page: Page, name: string): Promise<void> {
  const dir = process.env.REVIEW_DIR;
  if (!dir) return;
  mkdirSync(dir, { recursive: true });
  await page.screenshot({ path: join(dir, `${name}.png`), fullPage: true });
}
