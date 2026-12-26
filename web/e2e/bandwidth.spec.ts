import { expect, test } from '@playwright/test';
import { modbusPort, moveSteamValve, openPlant, record } from './evidence';
import { ModbusMaster } from './modbusMaster';

/** Critério 6 da Etapa 7, num arquivo só dele: mede 60 s, e assim corre ao lado dos outros testes. */

test('critério 6: a banda do WebSocket por cliente fica abaixo de 100 kbit/s', async ({
  page,
}, testInfo) => {
  test.setTimeout(180_000);
  const frames = {
    received: 0,
    receivedBytes: 0,
    sent: 0,
    sentBytes: 0,
    byType: {} as Record<string, number>,
  };
  page.on('websocket', (ws) => {
    ws.on('framereceived', (frame) => {
      const text = String(frame.payload);
      frames.received++;
      frames.receivedBytes += Buffer.byteLength(text);
      const type = (JSON.parse(text) as { type: string }).type;
      frames.byType[type] = (frames.byType[type] ?? 0) + 1;
    });
    ws.on('framesent', (frame) => {
      frames.sent++;
      frames.sentBytes += Buffer.byteLength(String(frame.payload));
    });
  });

  await openPlant(page);
  // Cenário de uso: mestre pareado escrevendo comando e heartbeat, e o operador mexendo no distúrbio.
  const master = await ModbusMaster.connect(await modbusPort(page));
  await page.getByTestId('pairing-dialog').getByRole('button', { name: 'Aceitar' }).click();
  await expect(page.getByTestId('master-status')).toHaveText('Mestre conectado');

  Object.assign(frames, { received: 0, receivedBytes: 0, sent: 0, sentBytes: 0, byType: {} });
  const started = Date.now();
  let heartbeat = 0;
  while (Date.now() - started < 60_000) {
    await master.writeHoldingRegister(10, ++heartbeat & 0xffff);
    if (heartbeat % 40 === 0) await moveSteamValve(page, heartbeat % 80 === 0 ? 50 : 60);
    await page.waitForTimeout(250);
  }
  const seconds = (Date.now() - started) / 1000;
  master.close();

  // Cabeçalho de quadro do servidor (sem máscara): 2 bytes até 125 de carga, 4 bytes até 65535.
  const headerBytes = frames.received * 4;
  const payloadKbit = (frames.receivedBytes * 8) / 1000 / seconds;
  const withHeadersKbit = ((frames.receivedBytes + headerBytes) * 8) / 1000 / seconds;
  expect(withHeadersKbit).toBeLessThanOrEqual(100);

  await record(testInfo, 'criterio-6-banda', {
    seconds,
    framesReceived: frames.received,
    statesPerSecond: (frames.byType.state ?? 0) / seconds,
    messagesByType: frames.byType,
    payloadBytes: frames.receivedBytes,
    payloadKbitPerSecond: payloadKbit,
    withFrameHeadersKbitPerSecond: withHeadersKbit,
    sentFrames: frames.sent,
    sentKbitPerSecond: ((frames.sentBytes + frames.sent * 8) * 8) / 1000 / seconds,
  });
});
