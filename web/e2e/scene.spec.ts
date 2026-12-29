import { expect, test, type Page } from '@playwright/test';
import { evidence, modbusPort, openPlant, record } from './evidence';
import { serveBuildingOnly } from './lightModel';
import { ModbusMaster } from './modbusMaster';

/** Critérios de validação da Etapa 14A (planta em 3D), com o servidor de verdade. */

const scene = (page: Page) => page.getByTestId('scene');
const canvas = (page: Page) => page.getByTestId('scene-canvas');

async function sceneReady(page: Page): Promise<void> {
  await expect(scene(page)).toHaveAttribute('data-status', 'ready', { timeout: 120_000 });
}

async function open3d(page: Page): Promise<void> {
  await page.getByTestId('process-view-3d').click();
  await sceneReady(page);
}

async function position(page: Page): Promise<[number, number, number]> {
  const text = (await canvas(page).getAttribute('data-position')) ?? '';
  return text.split(' ').map(Number) as [number, number, number];
}

const loadingTest = 'a 50 Mbit/s, a cena abre em até 10 s, e em até 3 s com o cache';

// Sem placa de vídeo (CI), a cena é desenhada pela CPU: na qualidade baixa e só com o prédio, para os comandos chegarem a
// tempo. O teste do carregamento usa sempre o modelo inteiro.
test.beforeEach(async ({ page }, { title }) => {
  if (process.env.E2E_GPU) return;
  if (title !== loadingTest) await serveBuildingOnly(page);
  await page.addInitScript(() => localStorage.setItem('instrumenta:scene-quality', 'low'));
});

test('o Babylon só é baixado com a cena, e nada vem de outro domínio', async ({ page }) => {
  const requests: string[] = [];
  page.on('request', (request) => requests.push(request.url()));
  await page.goto('/');
  await openPlant(page);
  expect(requests.filter((url) => /babylon|SceneView|\.glb/.test(url))).toEqual([]);

  await open3d(page);
  expect(requests.some((url) => /babylon/.test(url))).toBe(true);
  expect(requests.some((url) => /\/model\/[0-9a-f]{64}\.glb$/.test(url))).toBe(true);
  const outside = requests.filter((url) => {
    const { protocol, host } = new URL(url);
    return protocol.startsWith('http') && host !== new URL(page.url()).host;
  });
  expect(outside).toEqual([]);

  // Depois de uma atualização, quem já abriu o site recebe o código novo: a página é conferida a cada visita, e só o que
  // tem o conteúdo no endereço fica guardado sem perguntar.
  const cacheOf = async (url: string) =>
    (await page.request.get(url)).headers()['cache-control'] ?? '';
  for (const path of ['/', '/scenarios']) expect(await cacheOf(path)).toBe('no-cache');
  const script = requests.find((url) => /\/assets\/.*\.js$/.test(url)) ?? '';
  expect(await cacheOf(script)).toContain('immutable');
});

test(loadingTest, async ({ page }, testInfo) => {
  test.setTimeout(300_000);
  await openPlant(page);
  await page.evaluate(() => localStorage.setItem('instrumenta:process-view', '3d'));
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Network.enable');
  await cdp.send('Network.clearBrowserCache');
  await cdp.send('Network.emulateNetworkConditions', {
    offline: false,
    latency: 60,
    downloadThroughput: 50e6 / 8,
    uploadThroughput: 10e6 / 8,
  });

  const measure = async () => {
    const start = Date.now();
    await page.reload();
    await sceneReady(page);
    const seconds = (Date.now() - start) / 1000;
    const transferredBytes = await page.evaluate(() =>
      performance
        .getEntriesByType('resource')
        .reduce((sum, entry) => sum + (entry as PerformanceResourceTiming).transferSize, 0),
    );
    return { seconds, transferredBytes };
  };
  const first = await measure();
  const second = await measure();
  const rendering = await page.evaluate(async () => {
    const gl = document.createElement('canvas').getContext('webgl2');
    const info = gl?.getExtension('WEBGL_debug_renderer_info');
    const renderer = info ? String(gl?.getParameter(info.UNMASKED_RENDERER_WEBGL)) : '';
    const frame = () => new Promise(requestAnimationFrame);
    let frames = 0;
    const start = performance.now();
    while (performance.now() - start < 3000) {
      await frame();
      frames++;
    }
    return { renderer, framesPerS: frames / 3, size: [innerWidth, innerHeight] };
  });
  await record(testInfo, 'carregamento', {
    mbitPerS: 50,
    latencyMs: 60,
    first,
    second,
    ...rendering,
  });
  // O critério vale com placa de vídeo (E2E_GPU=1); sem ela, quem demora é a montagem da cena pela CPU, e não a rede.
  expect(first.seconds).toBeLessThan(process.env.E2E_GPU ? 10 : 60);
  expect(second.seconds).toBeLessThan(process.env.E2E_GPU ? 3 : 60);
  expect(second.transferredBytes).toBeLessThan(first.transferredBytes / 5);
});

test('anda pelo teclado, vai a um equipamento e troca a câmera', async ({ page }, testInfo) => {
  await openPlant(page);
  await open3d(page);
  await evidence(page, testInfo, 'cena');
  const start = await position(page);

  await canvas(page).focus();
  await page.keyboard.down('KeyW');
  await expect
    .poll(async () => {
      const now = await position(page);
      return Math.hypot(now[0] - start[0], now[2] - start[2]);
    })
    .toBeGreaterThan(1);
  await page.keyboard.up('KeyW');

  // Com a aba escondida, a cena não desenha nem anda.
  const setVisibility = (state: string) =>
    page.evaluate((value) => {
      Object.defineProperty(document, 'visibilityState', { value, configurable: true });
      document.dispatchEvent(new Event('visibilitychange'));
    }, state);
  await setVisibility('hidden');
  const hidden = await position(page);
  await page.keyboard.down('KeyS');
  await page.waitForTimeout(500);
  expect(await position(page)).toEqual(hidden);
  await page.keyboard.up('KeyS');
  await setVisibility('visible');

  // "Ir para", só com o teclado: a pessoa chega e já pode andar.
  await page.getByTestId('scene-go-to').focus();
  await page.keyboard.press('Enter');
  await page.getByTestId('go-to-LT-101').focus();
  await page.keyboard.press('Enter');
  await expect.poll(async () => (await position(page))[1]).toBeCloseTo(3.7, 1);
  await expect(canvas(page)).toBeFocused();
  await evidence(page, testInfo, 'plataforma');

  await page.getByTestId('camera-orbit').click();
  const box = await canvas(page).boundingBox();
  if (!box) throw new Error('canvas sem tamanho');
  const orbit = await position(page);
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 200, box.y + box.height / 2, { steps: 5 });
  await page.mouse.up();
  await expect
    .poll(async () => Math.abs((await position(page))[0] - orbit[0]))
    .toBeGreaterThan(0.2);

  // A roda aproxima a câmera, e o espaço pula: nenhum dos dois rola a página.
  const scrolled = () => page.evaluate(() => window.scrollY);
  const before = await scrolled();
  const far = await position(page);
  await page.mouse.wheel(0, -400);
  await expect
    .poll(async () => {
      const near = await position(page);
      return Math.hypot(near[0] - far[0], near[1] - far[1], near[2] - far[2]);
    })
    .toBeGreaterThan(0.1);
  expect(await scrolled()).toBe(before);
  await page.getByTestId('camera-walk').click();
  await expect(canvas(page)).toBeFocused();
  await expect.poll(async () => (await position(page))[1]).toBeCloseTo(3.7, 1);
  // Z aproxima enquanto apertado, para ler um mostrador.
  const zoom = async () => Number(await canvas(page).getAttribute('data-zoom'));
  await page.keyboard.down('KeyZ');
  await expect.poll(zoom).toBeGreaterThan(3);
  await page.keyboard.up('KeyZ');
  await expect.poll(zoom).toBeLessThan(1.1);
  // O pulo dura meio segundo: quem guarda a maior altura é a própria página, que vê todos os quadros.
  await canvas(page).evaluate((element) => {
    new MutationObserver(() => {
      const height = Number(element.dataset.position?.split(' ')[1]);
      element.dataset.highest = String(Math.max(height, Number(element.dataset.highest ?? 0)));
    }).observe(element, { attributeFilter: ['data-position'] });
  });
  await page.keyboard.press('Space');
  await expect
    .poll(async () => Number(await canvas(page).getAttribute('data-highest')))
    .toBeGreaterThan(3.8);
  expect(await scrolled()).toBe(before);
});

test('em tela cheia, o pareamento e o alarme aparecem e podem ser respondidos', async ({
  page,
}, testInfo) => {
  await openPlant(page);
  const port = await modbusPort(page);
  await open3d(page);
  await page.getByTestId('fullscreen').click();
  await expect.poll(() => page.evaluate(() => document.fullscreenElement !== null)).toBe(true);
  await expect(page.getByTestId('tab-process')).toBeHidden();
  const view = page.viewportSize();
  const box = await scene(page).boundingBox();
  if (!view || !box) throw new Error('cena sem tamanho');
  expect(box.width).toBe(view.width);
  expect(box.y + box.height).toBeLessThanOrEqual(view.height);

  // Com o mouse preso na cena, o pedido o solta para a pessoa responder.
  await canvas(page).click();
  const master = await ModbusMaster.connect(port);
  const dialog = page.getByTestId('pairing-dialog');
  await expect(dialog).toBeVisible();
  expect(await page.evaluate(() => document.pointerLockElement === null)).toBe(true);
  await evidence(page, testInfo, 'tela-cheia-pareamento');
  await dialog.getByRole('button', { name: 'Aceitar' }).click();
  await expect(page.getByTestId('master-status')).toHaveText('Mestre conectado');

  // Combustível todo aberto: a pressão sobe até PSH-101, em uns 30 s.
  await master.writeHoldingRegister(1, 27648);
  const alarm = page.getByText(/PSH-101/).first();
  await expect(alarm).toBeVisible({ timeout: 90_000 });
  await expect(alarm).toBeInViewport();
  expect(await page.evaluate(() => document.fullscreenElement !== null)).toBe(true);
  await evidence(page, testInfo, 'tela-cheia-alarme');
  master.close();

  // M prende e solta o mouse sem sair da tela cheia, e o botão de sair continua à mão.
  const locked = () => page.evaluate(() => document.pointerLockElement !== null);
  await canvas(page).focus();
  await page.keyboard.press('KeyM');
  await expect.poll(locked).toBe(true);
  await page.keyboard.press('KeyM');
  await expect.poll(locked).toBe(false);
  expect(await page.evaluate(() => document.fullscreenElement !== null)).toBe(true);
  await page.getByTestId('fullscreen').click();
  await expect(page.getByTestId('tab-process')).toBeVisible();
});

test('trocar entre 2D e 3D 20 vezes não acumula memória', async ({ page }, testInfo) => {
  await page.addInitScript(() => {
    const contexts: WebGL2RenderingContext[] = [];
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (
      this: HTMLCanvasElement,
      ...args: [string, unknown?]
    ) {
      const context = original.apply(this, args as [string]) as WebGL2RenderingContext | null;
      if (context instanceof WebGL2RenderingContext && !contexts.includes(context))
        contexts.push(context);
      return context;
    } as typeof original;
    Object.assign(window, {
      liveContexts: () => contexts.filter((context) => !context.isContextLost()).length,
    });
  });
  await openPlant(page);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('HeapProfiler.enable');
  const heapMb = async () => {
    await cdp.send('HeapProfiler.collectGarbage');
    const { usedSize } = await cdp.send('Runtime.getHeapUsage');
    return usedSize / 1e6;
  };
  const toggle = async () => {
    await open3d(page);
    await page.getByTestId('process-view-2d').click();
    await expect(scene(page)).toHaveCount(0);
  };

  const toggles = 20;
  test.setTimeout(300_000);
  // As primeiras enchem os caches (código, shaders); a comparação começa depois delas.
  for (let i = 0; i < 3; i++) await toggle();
  const before = await heapMb();
  for (let i = 0; i < toggles - 3; i++) await toggle();
  const after = await heapMb();
  const contexts = await page.evaluate(() =>
    (window as unknown as { liveContexts: () => number }).liveContexts(),
  );
  await record(testInfo, 'memoria', { toggles, heapMb: [before, after], contexts });
  expect(contexts).toBe(0);
  expect(after - before).toBeLessThan(15);
});

test('sem WebGL 2, a planta abre em 2D com um aviso', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('instrumenta:process-view', '3d');
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (
      this: HTMLCanvasElement,
      ...args: [string, unknown?]
    ) {
      return String(args[0]).startsWith('webgl') ? null : original.apply(this, args as [string]);
    } as typeof original;
  });
  await openPlant(page);
  await expect(page.getByTestId('scene-unsupported')).toBeVisible();
  await expect(page.locator('.synoptic')).toBeVisible();
  await expect(scene(page)).toHaveCount(0);
});

test('se o modelo não chega, a cena explica e deixa tentar de novo', async ({ page }) => {
  await openPlant(page);
  await page.route('**/model/*.glb', (route) => route.abort());
  await page.getByTestId('process-view-3d').click();
  await expect(scene(page)).toHaveAttribute('data-status', 'failed');
  await page.unroute('**/model/*.glb');
  await page.getByTestId('scene-retry').click();
  await sceneReady(page);
});
