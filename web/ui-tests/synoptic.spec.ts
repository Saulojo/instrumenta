import { expect, test, type Page } from '@playwright/test';
import { mockServer, plantPath, settle, type Messages } from './harness';

/**
 * Sinóptico da caldeira: as etiquetas são HTML com fundo opaco por cima do desenho (para ficarem legíveis sobre
 * as linhas). Nenhuma pode cobrir um símbolo (válvula, bomba), um texto do desenho ou outra etiqueta, nem com
 * as quatro medições forçadas (a caixa cresce com a marca FORÇADO). Captura da revisão de 21/12/2026: a etiqueta
 * da P-101 cortava o atuador da FV-101.
 */

/** As quatro medições forçadas, como na revisão do autor. */
function allForced(m: Messages): void {
  Object.assign(m.forced, {
    inputs: ['LT-101', 'PT-101', 'FT-101', 'FT-102'].map((signal) => ({
      area: 'input-register',
      signal,
      value: 0,
    })),
  });
}

interface Box {
  name: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Caixas na tela; o nome vem do atributo dado (ou do texto, sem atributo), para a mensagem de erro. */
async function boxes(page: Page, selector: string, nameAttribute?: string): Promise<Box[]> {
  return page.locator(selector).evaluateAll(
    (elements, attribute) =>
      elements.map((el) => {
        const r = el.getBoundingClientRect();
        const name = (attribute ? el.getAttribute(attribute) : el.textContent) ?? '?';
        return { name, x: r.x, y: r.y, width: r.width, height: r.height };
      }),
    nameAttribute,
  );
}

const overlaps = (a: Box, b: Box) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

for (const width of [1440, 1280]) {
  test(`etiquetas do sinóptico não cobrem símbolos nem textos (${width} px)`, async ({ page }) => {
    await page.setViewportSize({ width, height: 1000 });
    await mockServer(page, { edit: allForced });
    await page.goto(plantPath);
    await expect(page.getByTestId('tag-FT-101')).toHaveAttribute('data-state', 'forced');
    await settle(page);

    const items = await boxes(page, '.synoptic__item > *', 'data-testid');
    // Válvulas e bomba (pela posição no desenho); o tubulão fica de fora: TB-101 é escrito dentro dele.
    const symbols = await boxes(page, '.synoptic__drawing > g.ui-sym:not(:has(rect))', 'transform');
    const labels = await boxes(page, '.synoptic__label');
    expect(items.length).toBeGreaterThanOrEqual(12);
    expect(symbols.length).toBe(4);

    const problems: string[] = [];
    items.forEach((item, i) => {
      for (const other of [...symbols, ...labels, ...items.slice(i + 1)]) {
        if (overlaps(item, other)) problems.push(`${item.name} × ${other.name}`);
      }
    });
    expect(problems).toEqual([]);
  });
}
