import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { mailDir } from '../playwright.config';
import {
  createPlantFromScenarios,
  evidence,
  modbusPort,
  numberAttribute,
  openPlant,
  record,
} from './evidence';
import { ModbusMaster } from './modbusMaster';

/**
 * Critérios de validação da Etapa 10 (contas e plantas salvas) no navegador, com o servidor e o PostgreSQL de
 * verdade e os e-mails gravados em arquivo. Evidências: EVIDENCE_DIR=../docs/validacao/etapa-10.
 */

const password = 'uma frase de teste';

/** Texto de um e-mail gravado pelo servidor (.eml), já decodificado; de um com HTML, só a parte em texto. */
function mailBody(source: string): string {
  const boundary = /^Content-Type:\s*multipart\/alternative;\s*boundary="([^"]+)"/im.exec(
    source,
  )?.[1];
  if (boundary) {
    const parts = source.split(`--${boundary}`).slice(1);
    return mailBody(
      (parts.find((part) => /^Content-Type:\s*text\/plain/im.test(part)) ?? '').trimStart(),
    );
  }
  const [head = '', ...rest] = source.split(/\r?\n\r?\n/);
  const body = rest.join('\n\n');
  const encoding = /^Content-Transfer-Encoding:\s*(\S+)/im.exec(head)?.[1]?.toLowerCase();
  if (encoding === 'base64') return Buffer.from(body, 'base64').toString('utf8');
  if (encoding === 'quoted-printable') {
    const bytes = body
      .replace(/=\r?\n/g, '')
      .replace(/=([0-9A-F]{2})/g, (_, hex: string) => String.fromCharCode(parseInt(hex, 16)));
    return Buffer.from(bytes, 'latin1').toString('utf8');
  }
  return body;
}

/** Espera o próximo e-mail para `email` com um link para `path` e devolve o link. */
async function linkFromMail(email: string, path: string, skip = 0): Promise<string> {
  let link = '';
  await expect
    .poll(() => {
      const links = readdirSync(mailDir)
        .filter((name) => name.endsWith('.eml'))
        .sort()
        .map((name) => readFileSync(join(mailDir, name), 'utf8'))
        .filter((source) => source.includes(`To: ${email}`))
        .flatMap((source) => mailBody(source).match(/https?:\/\/\S+/g) ?? [])
        .filter((url) => url.includes(path));
      link = links[skip] ?? '';
      return link;
    })
    .not.toBe('');
  return link;
}

async function signUp(page: Page, email: string, name: string): Promise<void> {
  await page.goto('/login');
  await page.getByTestId('auth-sign-up').click();
  await page.getByLabel('Nome de exibição').fill(name);
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Senha').fill(password);
  await page.getByTestId('auth-submit').click();
  await expect(page.getByTestId('mail-sent')).toContainText(email);
  await page.goto(await linkFromMail(email, '/account/confirm-email'));
  await page.getByRole('button', { name: 'Confirmar o e-mail' }).click();
  await page.getByText('Você já pode entrar').waitFor();
}

async function signIn(page: Page, email: string, secret = password): Promise<void> {
  await page.goto('/login');
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Senha').fill(secret);
  await page.getByTestId('auth-submit').click();
}

test('critério 1: cadastro, confirmação, login, logout e recuperação da senha', async ({
  page,
}, testInfo) => {
  const email = 'ana.fluxo@exemplo.org';
  await signUp(page, email, 'Ana Souza');
  expect(page.url()).not.toContain('code='); // o código sai da barra de endereço
  await signIn(page, email);
  await expect(page).toHaveURL('/plants');
  await expect(page.getByRole('button', { name: 'Ana Souza' })).toBeVisible();
  await evidence(page, testInfo, 'criterio-1-entrou');

  await page.getByRole('button', { name: 'Ana Souza' }).click();
  await page.getByTestId('sign-out').click();
  await expect(page.getByRole('link', { name: 'Entrar', exact: true })).toBeVisible();
  await page.goto('/plants');
  await expect(page).toHaveURL('/login?return=%2Fplants');

  await page.getByRole('button', { name: 'Esqueci a senha' }).click();
  await page.getByLabel('E-mail').fill(email);
  await page.getByTestId('auth-submit').click();
  const link = await linkFromMail(email, '/account/reset-password');
  await page.goto(link);
  await page.getByLabel('Senha nova').fill('outra frase de teste');
  await page.getByRole('button', { name: 'Salvar a senha' }).click();
  await page.getByText('Senha trocada').waitFor();

  await signIn(page, email);
  await expect(page.getByTestId('auth-error')).toHaveText('E-mail ou senha incorretos.');
  await signIn(page, email, 'outra frase de teste');
  await expect(page).toHaveURL('/plants');
});

test('critérios 3 e 4: a planta salva hiberna e volta do mesmo estado, na mesma porta', async ({
  page,
  browser,
}, testInfo) => {
  const email = 'bia.planta@exemplo.org';
  await signUp(page, email, 'Bia Lima');
  await signIn(page, email);
  await expect(page).toHaveURL('/plants');

  await page.goto('/scenarios');
  await page.getByTestId('open-caldeira').click();
  await page.getByLabel('Nome da planta').fill('Bancada 3');
  await page.getByTestId('create-plant-submit').click();
  await page.waitForURL(/\/plants\/[0-9a-f-]+$/);
  const url = page.url();
  await expect(page.getByTestId('connection-status')).toHaveAttribute('data-status', 'connected');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Bancada 3');
  const port = await modbusPort(page);
  const master = await ModbusMaster.connect(port);
  await page.getByTestId('pairing-dialog').getByRole('button', { name: 'Aceitar' }).click();
  await expect(page.getByTestId('master-status')).toHaveText('Mestre conectado');
  await master.writeHoldingRegister(0, 20000);
  master.close();
  await page.waitForTimeout(3000);
  await page.getByTestId('pause').click();
  await expect(page.getByTestId('paused-notice')).toBeVisible();
  const read = async () => ({
    time: await numberAttribute(page, 'simulated-time'),
    level: await numberAttribute(page, 'trend-value-LT-101'),
    pressure: await numberAttribute(page, 'trend-value-PT-101'),
  });
  const before = await read();

  // Hiberna com a página aberta, como a esquecida. O pedido substitui a espera de 30 minutos; os tempos estão nos
  // testes do servidor.
  const status = await page.evaluate(
    async (id) => (await fetch(`/api/plants/${id}/hibernate`, { method: 'POST' })).status,
    url.split('/').pop(),
  );
  expect(status).toBe(204);
  await expect(page.getByRole('heading', { name: 'A planta está hibernando' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Retomar' })).toBeVisible();
  await evidence(page, testInfo, 'criterio-3-pagina-esquecida');
  await page.goto('/plants');
  await expect(page.getByTestId('plant-row')).toHaveAttribute('data-status', 'hibernated');
  await evidence(page, testInfo, 'criterio-3-hibernada');

  // Outra pessoa, mesmo com o endereço, não abre.
  const stranger = await browser.newContext();
  const other = await stranger.newPage();
  await other.goto(url);
  await expect(other.getByRole('heading', { name: 'Esta planta não existe mais' })).toBeVisible();
  await stranger.close();

  await page.getByRole('link', { name: 'Abrir Bancada 3' }).click();
  await expect(page.getByTestId('paused-notice')).toBeVisible();
  expect(await read()).toEqual(before);
  expect(await modbusPort(page)).toBe(port);
  await expect(page.getByTestId('port-changed')).toBeHidden();
  await expect(page.getByTestId('master-status')).toHaveText('Nenhum mestre conectado');
  await page.getByTestId('pause').click();
  await expect
    .poll(() => numberAttribute(page, 'simulated-time'))
    .toBeGreaterThan(before.time + 0.5);
  await evidence(page, testInfo, 'criterio-3-retomada');
  await record(testInfo, 'criterio-3-retomada', { before, port });

  await page.goto('/plants');
  await page.getByRole('button', { name: 'Ações' }).click();
  await page.getByRole('menuitem', { name: 'Ensaios gravados…' }).click();
  await expect(page.getByTestId('trial')).toHaveCount(2);
});

test('critério 5: o visitante tem uma planta, com prazo, e só ele a abre', async ({
  page,
  browser,
}, testInfo) => {
  await page.goto('/scenarios');
  await page.getByTestId('open-caldeira').click();
  await expect(page.getByTestId('visitor-notice')).toContainText('60 minutos');
  await expect(page.getByLabel('Nome da planta')).toBeHidden();
  const first = await openPlant(page);
  await expect(page.getByTestId('visitor-time')).toHaveText(/Visitante · (59|60) min restantes/);
  await page.getByTestId('plant-menu').click();
  await expect(page.getByRole('menuitem', { name: 'Renomear planta…' })).toBeHidden();
  await evidence(page, testInfo, 'criterio-5-visitante');

  // A segunda planta: volta para a que já está aberta, ou troca.
  await createPlantFromScenarios(page);
  await page.getByTestId('open-existing').click();
  await expect(page).toHaveURL(new RegExp(first));
  await createPlantFromScenarios(page);
  await page.getByTestId('end-existing').click();
  await page.waitForURL((url) => /\/plants\//.test(url.pathname) && !url.href.includes(first));

  const stranger = await browser.newContext();
  const other = await stranger.newPage();
  await other.goto(page.url());
  await expect(other.getByRole('heading', { name: 'Esta planta não existe mais' })).toBeVisible();
  await stranger.close();
});

test('critério 6: excluir a conta encerra a sessão e o login deixa de valer', async ({
  page,
}, testInfo) => {
  const email = 'caio.saida@exemplo.org';
  await signUp(page, email, 'Caio Reis');
  await signIn(page, email);
  await expect(page).toHaveURL('/plants');
  await openPlant(page);
  const url = page.url();

  await page.goto('/account');
  const downloading = page.waitForEvent('download');
  await page.getByTestId('export-account').click();
  const data = JSON.parse(readFileSync(await (await downloading).path(), 'utf8')) as {
    account: { email: string };
    plants: { state: string | null }[];
  };
  expect(data.account.email).toBe(email);
  expect(data.plants).toHaveLength(1);
  expect(data.plants[0]?.state).toBeTruthy();

  await page.getByTestId('delete-account').click();
  await evidence(page, testInfo, 'criterio-6-excluir');
  await page.getByLabel('Digite a sua senha para confirmar').fill(password);
  await page
    .getByTestId('delete-account-dialog')
    .getByRole('button', { name: 'Excluir a conta' })
    .click();
  await expect(page).toHaveURL('/');
  await expect(page.getByRole('link', { name: 'Entrar', exact: true })).toBeVisible();
  await page.goto(url);
  await expect(page.getByRole('heading', { name: 'Esta planta não existe mais' })).toBeVisible();
  await signIn(page, email);
  await expect(page.getByTestId('auth-error')).toHaveText('E-mail ou senha incorretos.');
});
