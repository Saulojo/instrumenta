import { expect, test } from '@playwright/test';
import { compareScreenshots, expectAccessible, reviewShot, settle } from './harness';

/**
 * Catálogo de componentes (Etapa D2): cada seção nos dois temas lado a lado. O axe olha a página inteira; no
 * Linux do CI, cada seção é comparada com a captura de referência.
 */
const catalogUrl = 'http://127.0.0.1:4174/catalog.html';

test('catálogo: todos os componentes nos dois temas, acessível', async ({ page }, testInfo) => {
  await page.goto(catalogUrl);
  const sections = page.locator('section.catalog__section');
  await expect(sections.first()).toBeVisible();
  await settle(page);
  await expectAccessible(page, testInfo, 'catalogo');
  await reviewShot(page, 'catalogo');

  const ids = await sections.evaluateAll((all) =>
    all.map((s) => s.getAttribute('data-testid')?.replace('section-', '') ?? ''),
  );
  expect(ids.length).toBeGreaterThanOrEqual(14);
  if (compareScreenshots) {
    for (const id of ids) {
      await expect(page.getByTestId(`section-${id}`)).toHaveScreenshot(`catalogo-${id}.png`);
    }
  }
});
