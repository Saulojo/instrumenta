import { mkdirSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { expect, type Locator, type Page, type TestInfo } from '@playwright/test';

/**
 * Evidências dos critérios de validação. Com EVIDENCE_DIR definido (ex.: ../docs/validacao/etapa-08), as
 * medidas são gravadas lá, em JSON, e as capturas em ../img, com o nome da pasta como prefixo (ex.:
 * img/etapa-08-criterio-1-formato.png).
 */
export const evidenceDir = process.env.EVIDENCE_DIR;
export async function evidence(page: Page, testInfo: TestInfo, name: string): Promise<void> {
  const shot = await page.screenshot({ fullPage: true });
  await testInfo.attach(name, { body: shot, contentType: 'image/png' });
  if (evidenceDir) {
    const images = join(evidenceDir, '..', 'img');
    mkdirSync(images, { recursive: true });
    writeFileSync(join(images, `${basename(evidenceDir)}-${name}.png`), shot);
  }
}

export async function record(testInfo: TestInfo, name: string, data: object): Promise<void> {
  const text = JSON.stringify(data, null, 2);
  console.log(`${name}: ${text}`);
  await testInfo.attach(name, { body: text, contentType: 'application/json' });
  if (evidenceDir) {
    mkdirSync(evidenceDir, { recursive: true });
    writeFileSync(join(evidenceDir, `${name}.json`), text + '\n');
  }
}

/**
 * Cria a planta pelo caminho da interface (Etapa D2): cenários (T03), "Abrir planta" no cartão da caldeira e
 * "Abrir planta" no diálogo (T04), com a comunicação padrão.
 */
export async function createPlantFromScenarios(page: Page): Promise<void> {
  await page.goto('/scenarios');
  await page
    .getByRole('article', { name: 'Caldeira com tubulão' })
    .getByRole('button', { name: 'Abrir planta' })
    .click();
  await page
    .getByRole('dialog', { name: 'Abrir planta' })
    .getByRole('button', { name: 'Abrir planta' })
    .click();
}

/** Abre uma planta nova da caldeira pela seleção de cenários e espera a IHM conectar. */
export async function openPlant(page: Page): Promise<string> {
  await createPlantFromScenarios(page);
  await page.waitForURL(/\/plants\/[0-9a-f-]+$/);
  await expect(page.getByTestId('connection-status')).toHaveAttribute('data-status', 'connected');
  return new URL(page.url()).pathname.split('/').at(-1) ?? '';
}

export async function numberAttribute(
  page: Page,
  testId: string,
  name = 'data-value',
): Promise<number> {
  return Number(await page.getByTestId(testId).getAttribute(name));
}

export async function modbusPort(page: Page): Promise<number> {
  return Number(await page.getByTestId('modbus-port').textContent());
}

/**
 * Vai para uma ferramenta da planta (D49): pela aba, se já estiver aberta; senão, pelo menu de nova aba (+).
 */
export async function openTool(
  page: Page,
  id: 'connection' | 'settings' | 'monitor' | 'log',
): Promise<void> {
  const tab = page.getByTestId(`tab-${id}`);
  if ((await tab.count()) > 0) {
    await tab.click();
  } else {
    await page.getByTestId('new-tab').click();
    await page.getByTestId(`launch-${id}`).click();
  }
  await expect(tab).toHaveAttribute('aria-current', 'page');
}

/** Um item do menu Exportar da barra de estado (ensaio CSV, mapa de I/O CSV ou PDF), com o menu aberto. */
export async function exportItem(
  page: Page,
  id: 'download-csv' | 'io-map-csv' | 'io-map-pdf',
): Promise<Locator> {
  await page.getByTestId('export-menu').click();
  return page.getByTestId(id);
}

/** Leva o distúrbio FV-103 a `percent` pelo teclado, como um operador faria. */
export async function moveSteamValve(page: Page, percent: number): Promise<void> {
  const slider = page.getByTestId('disturbance-FV-103_command');
  await slider.focus();
  const current = Number(await slider.inputValue());
  const steps = Math.round(percent - current);
  for (let i = 0; i < Math.abs(steps); i++) {
    await page.keyboard.press(steps > 0 ? 'ArrowRight' : 'ArrowLeft');
  }
  await expect(page.getByTestId('disturbance-FV-103_command-value')).toHaveAttribute(
    'data-value',
    /^0\.\d+/,
  );
}
