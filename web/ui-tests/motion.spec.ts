import { expect, test } from '@playwright/test';
import { mockServer, plantPath } from './harness';

/**
 * Movimento (Etapa D2, parte H): transições curtas nos controles; com "reduzir movimento" no sistema, nenhuma
 * transição nem animação (WCAG 2.3.3). Os valores de processo nunca animam (ISA-101).
 */
const durations = (selector: string) =>
  `(() => { const s = getComputedStyle(document.querySelector('${selector}')); return [s.transitionDuration, s.animationDuration]; })()`;

test('controles com transição curta; valores de processo sem animação', async ({ page }) => {
  await mockServer(page);
  await page.goto(plantPath);
  await expect(page.getByTestId('simulated-time')).toBeVisible();
  const [button] = (await page.evaluate(durations('.ui-button'))) as string[];
  expect(button).toBe('0.12s');
  for (const selector of [
    '.ui-tag__value',
    '.ui-range__pointer',
    '.ui-alarms',
    '.ui-trend__line',
  ]) {
    const [transition, animation] = (await page.evaluate(durations(selector))) as string[];
    expect([transition, animation], selector).toEqual(['0s', '0s']);
  }
});

test('com "reduzir movimento", nenhuma transição nem animação', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await mockServer(page);
  await page.goto(plantPath);
  await expect(page.getByTestId('simulated-time')).toBeVisible();
  await page.getByTestId('new-tab').click();
  for (const selector of ['.ui-button', '.ui-popover', '.process', '.launcher__item']) {
    const [transition, animation] = (await page.evaluate(durations(selector))) as string[];
    expect([transition, animation], selector).toEqual(['0s', '0s']);
  }
});
