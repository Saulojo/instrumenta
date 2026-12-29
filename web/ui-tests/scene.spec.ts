import { expect, test } from '@playwright/test';
import { expectAccessible, mockServer, plantPath, reviewShot, useTheme } from './harness';
import fixture from './fixtures/caldeira.json' with { type: 'json' };

/**
 * Cena 3D (Etapa 14A), com o modelo de verdade e a planta de dados fixos: axe sem violações graves nos dois temas. A
 * captura comparada da cena vem na Etapa 14F, com os modelos definitivos.
 */
const modelFile = new URL('../../scenarios/caldeira/model.glb', import.meta.url);
const modelUrl = '/api/scenarios/caldeira/model/teste.glb';

for (const theme of ['light', 'dark'] as const) {
  test(`cena 3D, tema ${theme}`, async ({ page }, testInfo) => {
    await useTheme(page, theme);
    await page.addInitScript(() => {
      localStorage.setItem('instrumenta:process-view', '3d');
      // Aqui a cena é desenhada pela CPU, e a qualidade não muda o que se confere.
      localStorage.setItem('instrumenta:scene-quality', 'low');
    });
    await mockServer(page);
    await page.route('**/api/scenarios', (route) =>
      route.fulfill({
        json: fixture.scenarios.map((s) => ({ ...s, model: { url: modelUrl, bytes: 1_300_000 } })),
      }),
    );
    await page.route(`**${modelUrl}`, (route) =>
      route.fulfill({ path: modelFile.pathname.replace(/^\/([A-Za-z]:)/, '$1') }),
    );
    await page.goto(plantPath);
    const scene = page.getByTestId('scene');
    await expect(scene).toHaveAttribute('data-status', 'ready', { timeout: 45_000 });
    await expectAccessible(page, testInfo, `cena-3d-${theme}`);

    // A lista de lugares cabe na cena e rola.
    await page.getByTestId('scene-go-to').click();
    const items = page.locator('.scene__places [role="menuitem"]');
    await expect(items.first()).toBeInViewport();
    await page.keyboard.press('End');
    await expect(items.last()).toBeFocused();
    await expect(items.last()).toBeInViewport();
    await expectAccessible(page, testInfo, `cena-3d-lugares-${theme}`);
    await reviewShot(page, `cena-3d-${theme}`);
  });
}
