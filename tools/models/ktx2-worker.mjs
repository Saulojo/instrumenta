/** Comprime uma imagem PNG em KTX2 (UASTC), num processo à parte: export.mjs. */
import { parentPort } from 'node:worker_threads';
import { encodeToKTX2 } from 'ktx2-encoder';
import { PNG } from 'pngjs';

parentPort.on('message', async ({ id, png, srgb, rdo }) => {
  const encoded = await encodeToKTX2(png, {
    imageDecoder: (data) => {
      const image = PNG.sync.read(Buffer.from(data));
      return Promise.resolve({ ...image, data: new Uint8Array(image.data) });
    },
    isUASTC: true,
    needSupercompression: true,
    enableRDO: true,
    rdoQualityLevel: rdo,
    generateMipmap: true,
    isPerceptual: srgb,
    isSetKTX2SRGBTransferFunc: srgb,
  });
  parentPort.postMessage({ id, encoded });
});
