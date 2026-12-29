import { readFileSync } from 'node:fs';
import type { Page } from '@playwright/test';

/** Só o que a leitura abaixo usa do JSON de um .glb. */
interface BufferView {
  buffer: number;
  byteOffset?: number;
  byteLength: number;
  extensions?: {
    EXT_meshopt_compression?: { buffer: number; byteOffset?: number; byteLength: number };
  };
}
interface Gltf {
  nodes: { name: string; mesh?: number }[];
  meshes: { primitives: { indices?: number; attributes: Record<string, number> }[] }[];
  accessors: { bufferView?: number }[];
  bufferViews: BufferView[];
  buffers: { byteLength: number }[];
  materials: Record<string, unknown>[];
  textures?: unknown[];
  images?: unknown[];
  samplers?: unknown[];
}

const kept = /^(COL_|PREDIO_(piso|paredes|estrutura|faixas)$)/;
const jsonStart = 20;

/** Tira de um material tudo o que é textura. */
function withoutTextures(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(withoutTextures);
  if (value === null || typeof value !== 'object') return value;
  return Object.fromEntries(
    Object.entries(value)
      .filter(([key]) => !key.endsWith('Texture'))
      .map(([key, inner]) => [key, withoutTextures(inner)]),
  );
}

/**
 * O modelo de verdade só com o prédio, as colisões e os lugares, sem texturas. É para os testes sem placa de vídeo: a
 * planta inteira, com centenas de milhares de triângulos desenhados pela CPU, prende a página num runner lento do CI, e
 * eles conferem andar, botões e avisos, e não a imagem.
 */
export function buildingOnly(file: Buffer): Buffer {
  const jsonLength = file.readUInt32LE(12);
  const gltf = JSON.parse(file.subarray(jsonStart, jsonStart + jsonLength).toString()) as Gltf;
  const binary = file.subarray(jsonStart + jsonLength + 8);

  for (const node of gltf.nodes) if (!kept.test(node.name)) delete node.mesh;
  gltf.materials = gltf.materials.map((material) =>
    withoutTextures(material),
  ) as typeof gltf.materials;
  delete gltf.textures;
  delete gltf.images;
  delete gltf.samplers;

  // Só os trechos do arquivo que as malhas mantidas usam; os outros ficam com o endereço do primeiro, sem ninguém os ler.
  const used = new Set<number>();
  for (const { mesh } of gltf.nodes) {
    if (mesh === undefined) continue;
    for (const { indices, attributes } of gltf.meshes[mesh]?.primitives ?? []) {
      for (const accessor of [
        ...Object.values(attributes),
        ...(indices === undefined ? [] : [indices]),
      ]) {
        const view = gltf.accessors[accessor]?.bufferView;
        if (view !== undefined) used.add(view);
      }
    }
  }
  const chunks: Buffer[] = [];
  let length = 0;
  gltf.bufferViews.forEach((view, index) => {
    const source = view.extensions?.EXT_meshopt_compression ?? view;
    if (source.buffer !== 0) return;
    const start = source.byteOffset ?? 0;
    const data = used.has(index)
      ? binary.subarray(start, start + source.byteLength)
      : Buffer.alloc(0);
    source.byteOffset = used.has(index) ? length : 0;
    const padded = Buffer.concat([data, Buffer.alloc((4 - (data.length % 4)) % 4)]);
    chunks.push(padded);
    length += padded.length;
  });
  const buffer = gltf.buffers[0];
  if (buffer) buffer.byteLength = length;

  const text = Buffer.from(JSON.stringify(gltf));
  const json = Buffer.concat([text, Buffer.alloc((4 - (text.length % 4)) % 4, ' ')]);
  const header = Buffer.from(file.subarray(0, jsonStart));
  header.writeUInt32LE(jsonStart + json.length + 8 + length, 8);
  header.writeUInt32LE(json.length, 12);
  const binaryHeader = Buffer.alloc(8);
  binaryHeader.writeUInt32LE(length, 0);
  binaryHeader.write('BIN\0', 4, 'latin1');
  return Buffer.concat([header, json, binaryHeader, ...chunks]);
}

/**
 * Entrega à página o modelo só com o prédio, no lugar do que o servidor mandaria, e sem os panoramas dos reflexos: filtrá-los
 * pela CPU é o que mais demora ao abrir a cena, e ela abre sem eles.
 */
export async function serveBuildingOnly(page: Page): Promise<void> {
  const file = readFileSync(new URL('../../scenarios/caldeira/model.glb', import.meta.url));
  const body = buildingOnly(file);
  await page.route('**/api/scenarios/*/model/*.glb', (route) =>
    route.fulfill({ body, contentType: 'model/gltf-binary' }),
  );
  // Com 404, o Babylon desiste na hora; com a rede cortada, tentaria de novo por alguns segundos.
  await page.route('**/*.hdr', (route) => route.fulfill({ status: 404 }));
}
