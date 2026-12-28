import { expect, test, type Locator } from '@playwright/test';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { activityId, classId, live } from './classes.fixtures';
import {
  fixedNow,
  memberSession,
  mockServer,
  plantPath,
  settle,
  sharing,
  useTheme,
  type Messages,
} from './harness';

/**
 * Imagens dos guias (documentação, T26): as telas do Instrumenta que os guias citam, com os dados fixos,
 * recortadas no trecho que interessa. Só roda com DOCS_IMAGES=1 (as imagens ficam em docs/guias/img e são
 * refeitas quando a tela muda):
 *
 *   DOCS_IMAGES=1 npm run ui -- docs-images
 */
const outDir = fileURLToPath(new URL('../../docs/guias/img/', import.meta.url));
/** Recorte de um elemento; diálogos sem o canto arredondado (senão o fundo escurecido aparece nas pontas). */
const shot = (locator: Locator, name: string) =>
  locator.screenshot({
    path: join(outDir, name),
    style: '.ui-dialog { border-radius: 0; box-shadow: none; }',
  });

test.skip(!process.env.DOCS_IMAGES, 'só com DOCS_IMAGES=1');
test.use({ viewport: { width: 1280, height: 900 } });

const pending = (m: Messages) =>
  Object.assign(m.modbus, {
    pendingRequests: [
      {
        id: 'p-1',
        address: '192.168.0.20',
        requestedUtc: new Date(fixedNow.getTime() - 5000).toISOString(),
        expiresUtc: new Date(fixedNow.getTime() + 55_000).toISOString(),
        waitingConnections: 1,
      },
    ],
  });

const connected = (m: Messages) =>
  Object.assign(m.modbus, {
    authorizedMasters: ['192.168.0.20'],
    connections: [
      {
        id: 1,
        address: '192.168.0.20',
        port: 50109,
        connectedUtc: new Date(fixedNow.getTime() - 60_000).toISOString(),
        authorized: true,
      },
    ],
    requestsPerSecond: 20,
    requests: 1520,
  });

test('imagens do guia geral (modbus.md)', async ({ page }) => {
  await useTheme(page, 'light');
  await mockServer(page);
  await page.goto('/scenarios');
  await page.getByTestId('open-caldeira').click();
  const dialog = page.getByRole('dialog', { name: 'Abrir planta' });
  await dialog.locator('summary').click();
  await settle(page);
  await shot(dialog, 'criar-planta.png');

  await page.goto(plantPath);
  await expect(page.getByTestId('no-master')).toBeVisible();
  await settle(page);
  await shot(page.getByTestId('no-master'), 'sem-mestre.png');
});

test('imagem do pedido de pareamento', async ({ page }) => {
  await useTheme(page, 'light');
  await mockServer(page, { edit: pending });
  await page.goto(plantPath);
  const dialog = page.getByTestId('pairing-dialog');
  await expect(dialog).toBeVisible();
  await settle(page);
  await shot(dialog, 'pareamento.png');
});

test('imagens das abas Conexão, Configurações e Monitor', async ({ page }) => {
  await useTheme(page, 'light');
  await mockServer(page, { edit: connected });
  await page.goto(`${plantPath}#connection`);
  await expect(page.getByTestId('modbus-port')).toBeVisible();
  await settle(page);
  await shot(page.locator('.connection'), 'conexao.png');

  await page.goto(`${plantPath}#settings`);
  await expect(page.getByTestId('settings-format-float32')).toBeVisible();
  await settle(page);
  await shot(
    page.locator('section[aria-labelledby="settings-format"]'),
    'configuracoes-formato.png',
  );

  await page.goto(`${plantPath}#monitor`);
  await expect(page.getByTestId('monitor-input-register-LT-101-analog')).toBeVisible();
  await settle(page);
  await shot(page.getByTestId('monitor'), 'monitor.png');
});

/** Mestre conectado, LSHH-101 em alarme e LT-101 forçado: a tela com o que os guias explicam. */
const busy = (m: Messages) => {
  connected(m);
  Object.assign(m.alarms, {
    active: [
      {
        signal: 'LSHH-101',
        sinceTime: 26.9,
        sinceUtc: new Date(fixedNow.getTime() - 3000).toISOString(),
        priority: 2,
      },
    ],
  });
  Object.assign(m.forced, { inputs: [{ area: 'input-register', signal: 'LT-101', value: 1 }] });
};

test('imagens da tela da planta (tela-da-planta.md, exportar.md)', async ({ page }) => {
  await useTheme(page, 'light');
  await mockServer(page, { edit: busy });
  await page.goto(plantPath);
  await expect(page.getByTestId('tag-LT-101')).toBeVisible();
  await settle(page);
  await page.screenshot({ path: join(outDir, 'processo.png') });
  await shot(page.locator('.plant__top'), 'barra-de-estado.png');

  await page.getByTestId('tag-LT-101').click();
  await expect(page.getByTestId('faceplate')).toBeVisible();
  await settle(page);
  await shot(page.getByTestId('faceplate'), 'detalhe-instrumento.png');
  await page.keyboard.press('Escape');

  await page.getByTestId('new-tab').click();
  await settle(page);
  await shot(page.locator('.launcher'), 'nova-aba.png');
  await page.keyboard.press('Escape');

  await page.getByTestId('export-menu').click();
  await settle(page);
  await shot(page.locator('.plant-status .ui-popover'), 'exportar.png');
});

test('imagem do diálogo Compartilhar (compartilhar.md)', async ({ page }) => {
  await useTheme(page, 'light');
  await mockServer(page, {
    session: memberSession,
    edit: (m) => Object.assign(m.welcome.plant, { name: 'Bancada 3', saved: true }),
    api: { '/sharing': sharing },
  });
  await page.goto(plantPath);
  await page.getByTestId('share').click();
  await expect(page.getByTestId('share-code')).toHaveCount(2);
  await settle(page);
  await shot(page.getByTestId('share-dialog'), 'compartilhar.png');
});

test('imagem do painel do professor (turmas.md)', async ({ page }) => {
  await useTheme(page, 'light');
  await mockServer(page, { session: memberSession, live });
  await page.goto(`/classes/${classId}/activities/${activityId}/live`);
  await expect(page.getByTestId('panel-tile')).toHaveCount(10);
  await settle(page);
  await shot(page.getByTestId('class-panel'), 'painel-da-turma.png');
});

test('imagens de Gráficos, Log e Configurações', async ({ page }) => {
  await useTheme(page, 'light');
  await mockServer(page, {
    edit: (m) => {
      connected(m);
      const entry = (id: number, kind: string, args: Record<string, string>, count = 1) => ({
        id,
        sequence: id,
        kind,
        firstUtc: new Date(fixedNow.getTime() - (30 - id) * 1000).toISOString(),
        timeUtc: new Date(fixedNow.getTime() - (30 - id) * 1000).toISOString(),
        count,
        arguments: Object.entries(args).map(([name, value]) => ({ name, value })),
      });
      Object.assign(m.log, {
        entries: [
          entry(1, 'pairing-requested', { address: '192.168.0.20' }),
          entry(2, 'pairing-accepted', { address: '192.168.0.20', author: '192.168.0.15' }),
          entry(3, 'connection-authorized', { address: '192.168.0.20', port: '50109' }),
          entry(
            4,
            'modbus-exception',
            { address: '192.168.0.20', function: '3', code: '2', register: '200' },
            4,
          ),
          entry(5, 'setting-changed', {
            setting: 'format',
            old: 'counts27648',
            new: 'float32',
            author: '192.168.0.15',
          }),
        ],
      });
    },
  });
  await page.goto(`${plantPath}#trends`);
  await expect(page.getByTestId('chart-level')).toBeVisible();
  await settle(page);
  await page.screenshot({ path: join(outDir, 'graficos.png') });

  await page.goto(`${plantPath}#log`);
  await expect(page.getByTestId('log-entry').first()).toBeVisible();
  await settle(page);
  await shot(page.getByTestId('log'), 'log.png');

  await page.goto(`${plantPath}#settings`);
  await page.getByTestId('settings-format-float32').check();
  await page.getByTestId('settings-unit-id').fill('255');
  await settle(page);
  await shot(page.locator('.settings-bar'), 'configuracoes-pendentes.png');
});
