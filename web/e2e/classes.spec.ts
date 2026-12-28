import { readFileSync } from 'node:fs';
import { expect, test, type Browser, type Page } from '@playwright/test';
import { signIn, signUp } from './accounts';
import { evidence } from './evidence';
import { ModbusMaster } from './modbusMaster';

/**
 * Critério 5 da Etapa 12, com o servidor de verdade: criar turma, aluno entrar, criar atividade, professor injetar
 * falha e aluno ver o alarme. Mais a injeção que espera por quem está com a planta fechada (D92).
 * Evidências: EVIDENCE_DIR=../docs/validacao/etapa-12.
 */

/** Um navegador só da pessoa, já na conta dela. */
async function person(browser: Browser, name: string, email: string): Promise<Page> {
  const page = await (await browser.newContext({ locale: 'pt-BR' })).newPage();
  await signUp(page, email, name);
  await signIn(page, email);
  await expect(page).toHaveURL('/plants');
  return page;
}

async function connected(page: Page): Promise<void> {
  await expect(page.getByTestId('connection-status')).toHaveAttribute('data-status', 'connected');
}

const tile = (page: Page, name: string) => page.locator(`[data-group="${name}"]`);

/** Entra na turma com o código, pela página Turmas. */
async function join(page: Page, code: string): Promise<void> {
  await page.goto('/classes');
  await page.getByTestId('join-code').fill(code);
  await page.getByTestId('join-submit').click();
  await expect(page.getByRole('heading', { level: 1, name: 'Turma A' })).toBeVisible();
}

test('critério 5: da turma criada ao alarme na tela do aluno', async ({ browser }, testInfo) => {
  const [prof, ana, bia] = await Promise.all([
    person(browser, 'Rita Campos', 'rita@exemplo.org'),
    person(browser, 'Ana Souza', 'ana@exemplo.org'),
    person(browser, 'Bia Lima', 'bia@exemplo.org'),
  ]);

  // Criar turma, e os alunos entram pelo código.
  await prof.getByRole('link', { name: 'Turmas' }).click();
  await prof.getByTestId('create-class').click();
  await prof.getByLabel('Nome da turma').fill('Turma A');
  await prof.getByTestId('class-dialog').getByRole('button', { name: 'Criar turma' }).click();
  const code = (await prof.getByTestId('class-code').textContent()) ?? '';
  await Promise.all([join(ana, code), join(bia, code)]);

  // Criar atividade, uma planta por aluno.
  await prof.getByTestId('new-activity').click();
  await prof.getByLabel('Nome da atividade').fill('Malha de nível');
  await prof.getByRole('button', { name: 'Criar atividade' }).click();
  await expect(prof.getByTestId('activity')).toHaveCount(1);
  await prof.reload();
  await expect(prof.getByTestId('activity')).toContainText('uma planta por aluno (2)');
  await evidence(prof, testInfo, 'criterio-5-turma');

  // A Ana abre a planta e liga um mestre; a Bia ainda não abriu a dela.
  await ana.reload();
  await ana.getByTestId('open-activity').click();
  await connected(ana);
  await expect(ana.getByTestId('plant-menu')).toContainText('Malha de nível · Ana Souza');
  const port = Number(
    await ana.evaluate(async () => {
      const id = window.location.pathname.split('/').at(-1);
      return ((await (await fetch(`/api/plants/${id}/modbus`)).json()) as { port: number }).port;
    }),
  );
  const master = await ModbusMaster.connect(port);
  await ana.getByTestId('pairing-dialog').getByRole('button', { name: 'Aceitar' }).click();
  await expect(ana.getByTestId('master-status')).toHaveText('Mestre conectado');
  expect((await master.readInputRegisters(0, 1))[0]).toBeGreaterThan(13_000);

  // O professor vê as duas no painel e injeta em todas, avisando.
  await prof.getByTestId('follow-live').click();
  await expect(tile(prof, 'Ana Souza')).toHaveAttribute('data-status', 'running');
  await expect(tile(prof, 'Ana Souza')).toContainText('Mestre 127.0.0.1');
  await expect(tile(prof, 'Bia Lima')).toHaveAttribute('data-status', 'not-opened');
  await prof.getByTestId('inject-all').click();
  await prof.getByTestId('inject-announce').check();
  await prof
    .getByTestId('inject-dialog')
    .getByRole('button', { name: 'Injetar em todas…' })
    .click();
  await expect(prof.getByTestId('inject-confirm')).toContainText('1 planta fechada recebe');
  await prof
    .getByTestId('inject-confirm')
    .getByRole('button', { name: 'Injetar em todas' })
    .click();
  await expect(prof.getByTestId('toast')).toHaveText(
    'Aplicado em 1 planta. 1 recebe quando abrir.',
  );

  // A Ana vê o alarme, e o mestre dela lê 3,6 mA (−691).
  await expect(ana.locator('[data-alarm="fault:LT-101"]')).toContainText('sensor aberto');
  await expect(ana.getByTestId('tag-LT-101')).toHaveAttribute('data-state', 'fault');
  expect((await master.readInputRegisters(0, 1))[0]).toBe(65_536 - 691);
  await evidence(ana, testInfo, 'criterio-5-alarme-do-aluno');
  await expect(tile(prof, 'Ana Souza').getByTestId('tile-fault')).toContainText('LT-101');
  await expect(tile(prof, 'Bia Lima').getByTestId('tile-waiting')).toBeVisible();
  await evidence(prof, testInfo, 'criterio-5-painel');

  // A Bia abre depois e já encontra a falha.
  await bia.reload();
  await bia.getByTestId('open-activity').click();
  await connected(bia);
  await expect(bia.locator('[data-alarm="fault:LT-101"]')).toBeVisible();

  // Um distúrbio leva a pressão ao alarme do processo: com FV-103 fechada, o vapor não sai.
  await tile(prof, 'Bia Lima')
    .getByRole('button', { name: /^Injetar…/ })
    .click();
  await prof.getByTestId('inject-kind-disturbance').check();
  await prof.getByTestId('inject-value').fill('0');
  await prof
    .getByTestId('inject-dialog')
    .getByRole('button', { name: 'Injetar', exact: true })
    .click();
  await expect(bia.locator('[data-alarm="PSH-101"]')).toBeVisible({ timeout: 60_000 });
  await expect(ana.locator('[data-alarm="PSH-101"]')).toHaveCount(0);

  // Observar: vê o que a Ana vê, e ela sabe; os comandos ficam desligados.
  await tile(prof, 'Ana Souza')
    .getByRole('link', { name: 'Observar a planta de Ana Souza' })
    .click();
  await connected(prof);
  await expect(prof.getByTestId('observer-notice')).toBeVisible();
  await expect(prof.getByTestId('pause')).toBeDisabled();
  await expect(ana.getByTestId('present')).toHaveText('Na planta: você e Rita Campos (observando)');
  await evidence(prof, testInfo, 'criterio-5-professor-observando');
  await prof.getByRole('link', { name: 'Voltar ao painel da turma' }).click();

  // Retirar de todas e exportar.
  await prof.getByTestId('remove-all-faults').click();
  await expect(ana.getByTestId('alarms-none')).toBeVisible();
  await prof.getByTestId('export-trials').click();
  const [download] = await Promise.all([
    prof.waitForEvent('download'),
    prof.getByTestId('export-last').click(),
  ]);
  expect(download.suggestedFilename()).toBe('Malha de nível.zip');
  const zip = readFileSync(await download.path()).toString('latin1');
  expect(zip).toContain('Ana Souza.csv');
  expect(zip).toContain('Bia Lima.csv');

  // Encerrar: as duas telas dizem o porquê, e ninguém reabre.
  await prof.getByRole('button', { name: 'Ações' }).click();
  await prof.getByRole('menuitem', { name: 'Encerrar a atividade…' }).click();
  await prof.getByTestId('panel-confirm').getByRole('button', { name: 'Encerrar' }).click();
  for (const page of [ana, bia]) {
    await expect(page.getByRole('heading', { name: 'A atividade não está aberta' })).toBeVisible();
  }
  await master.closed;
  await ana.getByRole('link', { name: 'Voltar à turma' }).click();
  await expect(ana.getByTestId('activity')).toHaveAttribute('data-status', 'closed');
  await expect(ana.getByTestId('open-activity')).toHaveCount(0);
});
