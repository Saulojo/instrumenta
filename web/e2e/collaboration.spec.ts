import { readFileSync } from 'node:fs';
import { expect, test, type Browser, type Page } from '@playwright/test';
import { signIn, signUp } from './accounts';
import { evidence, modbusPort, moveSteamValve, openPlant, openTool, record } from './evidence';
import { ModbusMaster } from './modbusMaster';

/**
 * Critérios de validação da Etapa 11 (compartilhamento e operação colaborativa), com três navegadores de verdade:
 * quem criou a planta, quem recebeu acesso e quem não tem. Evidências: EVIDENCE_DIR=../docs/validacao/etapa-11.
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

/** Gera um código pelo diálogo Compartilhar, já aberto. */
async function generateCode(page: Page, uses: 'one' | 'many'): Promise<string> {
  const codes = page.getByTestId('share-code-text');
  const before = await codes.count();
  await page.getByTestId(`share-uses-${uses}`).click();
  await page.getByTestId('share-generate').click();
  await expect(codes).toHaveCount(before + 1);
  return (await codes.first().textContent()) ?? '';
}

const apiStatus = (page: Page, method: string, path: string) =>
  page.evaluate(
    async ([m, p]) => (await fetch(p ?? '', { method: m ?? '' })).status,
    [method, path],
  );

/** Aceita o pedido do mestre e espera a conexão dele ser atendida: antes disso, o que ele manda é descartado (D38). */
async function acceptMaster(page: Page, plantId: string, address: string): Promise<void> {
  const dialog = page.getByTestId('pairing-dialog');
  await expect(dialog).toContainText(address);
  await dialog.getByRole('button', { name: 'Aceitar' }).click();
  await expect
    .poll(() =>
      page.evaluate(
        async ([id, ip]) => {
          const response = await fetch(`/api/plants/${id}/modbus`);
          const { connections } = (await response.json()) as {
            connections: { address: string; authorized: boolean }[];
          };
          return connections.some((c) => c.address === ip && c.authorized);
        },
        [plantId, address],
      ),
    )
    .toBe(true);
}

/** Uma planta da Ana, com a Bia dentro. */
async function sharedPlant(
  browser: Browser,
  tag: string,
): Promise<{ ana: Page; bia: Page; id: string }> {
  const [ana, bia] = await Promise.all([
    person(browser, 'Ana Souza', `ana.${tag}@exemplo.org`),
    person(browser, 'Bia Lima', `bia.${tag}@exemplo.org`),
  ]);
  const id = await openPlant(ana);
  await ana.getByTestId('share').click();
  const code = await generateCode(ana, 'one');
  await ana.keyboard.press('Escape');
  await bia.getByTestId('join-code').fill(code);
  await bia.getByTestId('join-submit').click();
  await connected(bia);
  return { ana, bia, id };
}

test('critérios 1, 2 e 6: quem criou, quem recebeu acesso e quem não tem', async ({
  browser,
}, testInfo) => {
  const [ana, caio] = await Promise.all([
    person(browser, 'Ana Souza', 'ana.tres@exemplo.org'),
    person(browser, 'Caio Reis', 'caio.tres@exemplo.org'),
  ]);
  const biaEmail = 'bia.tres@exemplo.org';
  const bia = await (await browser.newContext({ locale: 'pt-BR' })).newPage();
  await signUp(bia, biaEmail, 'Bia Lima');
  const id = await openPlant(ana);
  const url = ana.url();

  await ana.getByTestId('share').click();
  const single = await generateCode(ana, 'one');
  const revoked = await generateCode(ana, 'many');
  expect(single).toMatch(/^[0-9A-HJKMNP-TV-Z]{4}-[0-9A-HJKMNP-TV-Z]{4}$/);

  // A Bia abre o link sem estar na conta: entra, volta ao convite e só então confirma. O código sai do endereço.
  await bia.goto(`/join#${single}`);
  await expect(bia).toHaveURL('/login?return=%2Fjoin');
  await bia.getByLabel('E-mail').fill(biaEmail);
  await bia.getByLabel('Senha').fill('uma frase de teste');
  await bia.getByTestId('auth-submit').click();
  await expect(bia).toHaveURL('/join');
  await expect(bia.getByTestId('join-code')).toHaveValue(single);
  await evidence(bia, testInfo, 'criterio-1-convite');
  await bia.getByTestId('join-submit').click();
  await expect(bia).toHaveURL(url);
  await connected(bia);

  // No diálogo aberto, a Ana vê a pessoa nova e o código de 1 uso sumir.
  await expect(ana.getByTestId('share-person')).toHaveCount(2);
  await expect(ana.getByTestId('share-code')).toHaveCount(1);
  await evidence(ana, testInfo, 'criterio-1-compartilhar');
  await ana.getByRole('button', { name: `Revogar o código ${revoked}` }).click();
  await expect(ana.getByTestId('share-code')).toHaveCount(0);
  await ana.keyboard.press('Escape');

  // Quem não tem acesso não entra: nem pelo endereço, nem com o código usado, nem com o revogado, nem pela API.
  await caio.goto(url);
  await expect(caio.getByRole('heading', { name: 'Esta planta não existe mais' })).toBeVisible();
  await evidence(caio, testInfo, 'criterio-1-sem-acesso');
  for (const code of [single, revoked]) {
    await caio.goto('/plants');
    await caio.getByTestId('join-code').fill(code);
    await caio.getByTestId('join-submit').click();
    await expect(caio.getByText('Este convite não vale mais')).toBeVisible();
  }
  await evidence(caio, testInfo, 'criterio-2-convite-recusado');
  expect(await apiStatus(caio, 'GET', `/api/plants/${id}`)).toBe(404);

  // A convidada opera: distúrbio, pausa e nome, e a Ana vê.
  await moveSteamValve(bia, 60);
  await bia.getByTestId('pause').click();
  await expect(ana.getByTestId('paused-notice')).toBeVisible();
  await expect(ana.getByTestId('disturbance-FV-103_command-value')).toHaveText(/^60,0/);
  await ana.getByTestId('pause').click();
  await expect(bia.getByTestId('paused-notice')).toBeHidden();
  await bia.getByTestId('plant-menu').click();
  await bia.getByRole('menuitem', { name: 'Renomear planta…' }).click();
  await bia.getByLabel('Nome da planta').fill('Nossa bancada');
  await bia.getByRole('button', { name: 'Salvar' }).click();
  await expect(ana.getByRole('heading', { level: 1 })).toHaveText('Nossa bancada');

  // Mas não exclui a planta nem remove pessoas, na tela e na API.
  await bia.getByTestId('share').click();
  await expect(bia.getByTestId('share-person')).toHaveCount(2);
  await expect(bia.getByRole('button', { name: /^Remover/ })).toHaveCount(0);
  await bia.keyboard.press('Escape');
  const anaId = await ana.evaluate(
    async () =>
      ((await (await fetch('/api/account/session')).json()) as { account: { id: string } }).account
        .id,
  );
  expect(await apiStatus(bia, 'DELETE', `/api/plants/${id}/people/${anaId}`)).toBe(403);
  expect(await apiStatus(bia, 'DELETE', `/api/plants/${id}`)).toBe(403);

  // Presença: tempo entre fechar ou abrir a página de uma e a outra ver, várias vezes.
  const times: { leave: number[]; enter: number[] } = { leave: [], enter: [] };
  const present = ana.getByTestId('present');
  await expect(present).toHaveText('Na planta: você e Bia Lima');
  await evidence(ana, testInfo, 'criterio-6-presenca');
  const context = bia.context();
  let page = bia;
  for (let round = 0; round < 5; round++) {
    let start = Date.now();
    const gone = present.waitFor({ state: 'detached' }).then(() => Date.now());
    await page.close();
    times.leave.push((await gone) - start);
    page = await context.newPage();
    start = Date.now();
    const back = present.waitFor({ state: 'visible' }).then(() => Date.now());
    await page.goto(url);
    times.enter.push((await back) - start);
  }
  await record(testInfo, 'criterio-6-presenca-ms', times);
  expect(Math.max(...times.leave, ...times.enter)).toBeLessThan(2000);

  // Minhas plantas da convidada: de quem é, e sair em vez de excluir.
  await connected(page);
  const list = await context.newPage();
  await list.goto('/plants');
  await expect(list.getByTestId('plant-row')).toContainText('de Ana Souza');
  await list.getByRole('button', { name: 'Ações' }).click();
  await expect(list.getByRole('menuitem', { name: 'Sair da planta…' })).toBeVisible();
  await expect(list.getByRole('menuitem', { name: 'Excluir…' })).toHaveCount(0);
  await evidence(list, testInfo, 'criterio-1-compartilhadas-comigo');

  // Removida, a Bia cai na hora, com a página aberta.
  await ana.getByTestId('share').click();
  await ana.getByRole('button', { name: 'Remover Bia Lima' }).click();
  await ana.getByTestId('remove-person-dialog').getByRole('button', { name: 'Remover' }).click();
  await expect(
    page.getByRole('heading', { name: 'Você não tem mais acesso a esta planta' }),
  ).toBeVisible();
  await evidence(page, testInfo, 'criterio-1-removida');
});

test('critérios 3 e 4: dois mestres, o aviso de conflito e um mestre por vez', async ({
  browser,
}, testInfo) => {
  const { ana, bia, id } = await sharedPlant(browser, 'mestres');
  const port = await modbusPort(ana);
  const first = await ModbusMaster.connect(port, '127.0.0.1');
  await acceptMaster(ana, id, '127.0.0.1');
  const second = await ModbusMaster.connect(port, '127.0.0.2');
  await acceptMaster(bia, id, '127.0.0.2');
  await expect(ana.getByTestId('pairing-dialog')).toBeHidden();

  // Malhas divididas: nível com um, pressão com o outro, e o heartbeat dos dois. Nenhum aviso.
  await openTool(ana, 'monitor');
  // Cada mestre manda uma requisição por vez.
  const cycle = async (master: ModbusMaster, valve: number, n: number) => {
    await master.writeHoldingRegister(valve, 15000 + n);
    await master.writeHoldingRegister(10, n);
  };
  for (let n = 0; n < 10; n++) {
    await Promise.all([cycle(first, 0, n), cycle(second, 1, n)]);
    await ana.waitForTimeout(100);
  }
  const water = ana.getByTestId('monitor-holding-register-FV-101_command-analog');
  const fuel = ana.getByTestId('monitor-holding-register-FV-102_command-analog');
  await expect(water).toHaveAttribute('data-author', '127.0.0.1');
  await expect(fuel).toHaveAttribute('data-author', '127.0.0.2');
  await expect(ana.getByTestId('write-conflict')).toBeHidden();

  // Os dois na válvula de água.
  await first.writeHoldingRegister(0, 15000);
  await second.writeHoldingRegister(0, 20000);
  for (const page of [ana, bia]) {
    await expect(page.getByTestId('write-conflict')).toContainText('127.0.0.1 e 127.0.0.2');
  }
  await expect(water).toHaveAttribute('data-conflict', 'true');
  await expect(water).toHaveAttribute('data-author', '127.0.0.2');
  await expect(fuel).toHaveAttribute('data-conflict', 'false');
  await evidence(ana, testInfo, 'criterio-3-conflito');
  await expect(ana.getByTestId('write-conflict')).toBeHidden(); // some 5 s depois da última disputa

  // Um por vez: retirar o segundo, mudar a política, e ele volta a pedir.
  await openTool(bia, 'connection');
  await bia.getByTestId('master-127.0.0.2').getByRole('button').click();
  await bia.getByRole('dialog').getByRole('button', { name: 'Retirar', exact: true }).click();
  await second.closed;
  await openTool(bia, 'settings');
  await bia.getByTestId('settings-master-policy-single').check();
  await bia.getByTestId('settings-apply').click();
  const again = await ModbusMaster.connect(port, '127.0.0.2');
  const dialog = ana.getByTestId('pairing-dialog');
  await expect(dialog).toContainText('aceitar desconecta o mestre 127.0.0.1');
  await evidence(ana, testInfo, 'criterio-4-um-por-vez');
  const ignored = await again.writeHoldingRegister(0, 1234).then(
    () => 'respondeu',
    (error: Error) => error.message,
  );
  expect(ignored).toBe('Sem resposta Modbus.');
  const [stillFirst] = await first.readHoldingRegisters(0, 1);
  expect(stillFirst).toBe(20000); // o comando do segundo não valeu, e o primeiro continua atendido
  await acceptMaster(ana, id, '127.0.0.2');
  await first.closed;
  await again.writeHoldingRegister(0, 4321);
  await expect(water).toHaveAttribute('data-raw', '4321');
  await record(testInfo, 'criterio-4-um-por-vez', { ignored, stillFirst });
  again.close();
});

test('critério 5: o log diz quem fez o quê e sai em CSV', async ({ browser }, testInfo) => {
  const { ana, bia } = await sharedPlant(browser, 'log');
  await moveSteamValve(bia, 65);
  await ana.getByTestId('pause').click();
  await expect(bia.getByTestId('paused-notice')).toBeVisible();
  await bia.getByTestId('pause').click();
  await openTool(ana, 'settings');
  await ana.getByTestId('settings-unit-id').fill('7');
  await ana.getByTestId('settings-apply').click();
  await openTool(ana, 'log');
  const row = (kind: string) => ana.locator(`[data-testid="log-entry"][data-kind="${kind}"]`);
  for (const [kind, text, author] of [
    ['invite-created', 'Código de convite criado.', 'Ana Souza'],
    ['person-joined', 'Bia Lima entrou no grupo da planta.', 'Bia Lima'],
    ['disturbance-changed', 'mudado para 65 %.', 'Bia Lima'],
    ['paused', 'Planta pausada', 'Ana Souza'],
    ['resumed', 'Planta retomada', 'Bia Lima'],
    ['setting-changed', 'Unit ID: 1 → 7.', 'Ana Souza'],
  ] as const) {
    await expect(row(kind)).toHaveCount(1); // arrastar o distúrbio é uma linha só
    await expect(row(kind)).toContainText(text);
    await expect(row(kind)).toContainText(author);
  }
  await evidence(ana, testInfo, 'criterio-5-log');

  const kinds = await ana
    .getByTestId('log-entry')
    .evaluateAll((rows) => rows.map((r) => r.getAttribute('data-kind')));
  const downloading = ana.waitForEvent('download');
  await ana.getByTestId('log-export').click();
  const download = await downloading;
  expect(download.suggestedFilename()).toMatch(/^caldeira-log-\d{8}-\d{6}\.csv$/);
  const csv = readFileSync(await download.path(), 'utf8');
  const lines = csv
    .replace(/^\uFEFF/, '')
    .trimEnd()
    .split('\n');
  expect(lines[0]).toBe('timeUtc,firstUtc,count,event,author,details');
  expect(lines.slice(1).map((line) => line.split(',')[3])).toEqual([...kinds].reverse());
  expect(csv).toContain(',setting-changed,Ana Souza,setting=unitId; old=1; new=7');
  await record(testInfo, 'criterio-5-csv', { lines });
});
