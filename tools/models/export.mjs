/**
 * Do .blend ao model.glb do cenário (D12, D107): exporta pelo Blender e comprime malhas (Meshopt) e texturas
 * (KTX2). O mesmo .blend gera sempre o mesmo arquivo, byte a byte.
 *
 *   npm run export -- caldeira                 → scenarios/caldeira/model.glb
 *   npm run export -- caldeira --rebuild       refaz antes o .blend, do CAD à luz gravada (precisa de sources/)
 *   npm run export -- caldeira --out x.glb     grava noutro lugar (para comparar)
 *
 * O Blender é achado por BLENDER (caminho do programa), pela pasta padrão ou pela Steam.
 */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { Worker } from 'node:worker_threads';
import { NodeIO } from '@gltf-transform/core';
import {
  ALL_EXTENSIONS,
  EXTMeshoptCompression,
  KHRTextureBasisu,
} from '@gltf-transform/extensions';
import { dedup, getTextureColorSpace, prune, quantize, reorder, weld } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';

const here = dirname(fileURLToPath(import.meta.url));
const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    rebuild: { type: 'boolean', default: false },
    blend: { type: 'string' },
    out: { type: 'string' },
  },
});
const scenario = positionals[0];
if (!scenario) throw new Error('Uso: npm run export -- <cenário> [--rebuild] [--out arquivo.glb]');

const blend = values.blend ? resolve(values.blend) : join(here, scenario, `${scenario}.blend`);
const target = values.out
  ? resolve(values.out)
  : join(here, '..', '..', 'scenarios', scenario, 'model.glb');

const candidates = [
  process.env.BLENDER,
  'C:/Program Files (x86)/Steam/steamapps/common/Blender/blender.exe',
  'C:/Program Files/Blender Foundation/Blender 5.3/blender.exe',
  '/usr/bin/blender',
  '/Applications/Blender.app/Contents/MacOS/Blender',
];
const blender = candidates.find((path) => path && existsSync(path));
if (!blender) throw new Error('Blender não encontrado: diga o caminho na variável BLENDER.');

/** Poucas threads: a exportação é leve, e o PC de quem modela fica livre. */
function runBlender(args) {
  execFileSync(
    blender,
    ['-t', '4', '--background', '--factory-startup', '--python-exit-code', '1', ...args],
    { stdio: ['ignore', 'ignore', 'inherit'], env: { ...process.env, MODEL_LIGHT: '1' } },
  );
}

/**
 * Compressão das texturas, que é a parte lenta: poucos processos ao mesmo tempo, e o resultado guardado pelo conteúdo,
 * para uma exportação que só mudou malhas não refazer todas.
 */
const cache = join(here, 'sources', 'work', 'ktx2');
const workers = Array.from({ length: 4 }, () => new Worker(new URL('ktx2-worker.mjs', import.meta.url)));
const waiting = new Map();
let next = 0;
for (const worker of workers) {
  worker.on('message', ({ id, encoded }) => {
    waiting.get(id).resolve(encoded);
    waiting.delete(id);
  });
  worker.on('error', (error) => {
    for (const { reject } of waiting.values()) reject(error);
  });
}

async function compress(job) {
  const key = createHash('sha256').update(job.png).update(`uastc ${job.srgb} ${job.rdo}`).digest('hex');
  const file = join(cache, `${key}.ktx2`);
  if (existsSync(file)) return new Uint8Array(readFileSync(file));
  const id = next++;
  const encoded = await new Promise((resolve, reject) => {
    waiting.set(id, { resolve, reject });
    workers[id % workers.length].postMessage({ ...job, id });
  });
  mkdirSync(cache, { recursive: true });
  writeFileSync(file, encoded);
  return encoded;
}

/**
 * Tira a precisão que não se vê (0,1 mm na posição, 1/4096 na textura, 12 bits na luz), para a malha comprimir melhor.
 */
function roundVertices(document) {
  const steps = { POSITION: 8192, TEXCOORD_0: 4096, TEXCOORD_1: 16384 };
  const done = new Set();
  for (const mesh of document.getRoot().listMeshes()) {
    for (const primitive of mesh.listPrimitives()) {
      for (const semantic of primitive.listSemantics()) {
        const accessor = primitive.getAttribute(semantic);
        if (done.has(accessor)) continue;
        done.add(accessor);
        const values = accessor.getArray();
        const step = steps[semantic];
        if (step) values.forEach((v, i) => (values[i] = Math.round(v * step) / step));
        else if (semantic === 'COLOR_0') {
          values.forEach((v, i) => (values[i] = Math.min(65535, Math.round(v / 16) * 16)));
        }
        accessor.setArray(values);
      }
    }
  }
}

const temporary = mkdtempSync(join(tmpdir(), 'instrumenta-model-'));
try {
  if (values.rebuild) {
    const work = join(here, 'sources', 'work', process.env.PLANT_HALL === 'classico' ? 'site-classico' : 'site');
    const script = (name) => ['--python', join(here, scenario, name), '--'];
    mkdirSync(work, { recursive: true });
    runBlender([...script('hall.py'), join(work, 'galpao.blend')]);
    runBlender([...script('equipment.py'), join(work, 'equipamentos.blend')]);
    runBlender([join(work, 'galpao.blend'), ...script('plant.py'), join(work, 'planta.blend')]);
    runBlender([join(work, 'planta.blend'), ...script('site.py'), blend]);
  }
  const raw = join(temporary, 'raw.glb');
  runBlender([blend, '--python', join(here, 'export_glb.py'), '--', raw]);

  await Promise.all([MeshoptEncoder.ready, MeshoptDecoder.ready]);
  const io = new NodeIO()
    .registerExtensions(ALL_EXTENSIONS)
    .registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });
  const document = await io.read(raw);

  await document.transform(
    dedup(),
    // As vistas e os alvos são nós sem malha: ficam.
    prune({ keepLeaves: true, keepAttributes: false }),
    roundVertices,
    weld(),
    reorder({ encoder: MeshoptEncoder, target: 'size' }),
    // Só as normais: quantizar posições mudaria a origem dos nós, que é o eixo de giro de discos e volantes.
    quantize({ pattern: /^NORMAL$/ }),
  );

  const textures = document.getRoot().listTextures();
  const lights = new Set(
    document
      .getRoot()
      .listMaterials()
      .map((material) => material.getOcclusionTexture()),
  );
  await Promise.all(
    textures.map(async (texture) => {
      if (texture.getMimeType() !== 'image/png') {
        throw new Error(`A textura ${texture.getName()} é ${texture.getMimeType()}; use PNG no Blender.`);
      }
      const encoded = await compress({
        png: texture.getImage(),
        srgb: getTextureColorSpace(texture) === 'srgb',
        // Na textura de luz, perda demais vira manchas nas paredes lisas.
        rdo: lights.has(texture) ? 1 : 2.5,
      });
      texture.setImage(encoded).setMimeType('image/ktx2').setURI('');
    }),
  );
  if (textures.length > 0) document.createExtension(KHRTextureBasisu).setRequired(true);
  document
    .createExtension(EXTMeshoptCompression)
    .setRequired(true)
    .setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });

  await io.write(target, document);
  const size = (list) => (list.reduce((sum, item) => sum + item, 0) / 1e6).toFixed(2);
  console.log(`${textures.length} texturas, ${size(textures.map((texture) => texture.getImage().length))} MB`);
} finally {
  rmSync(temporary, { recursive: true, force: true });
  await Promise.all(workers.map((worker) => worker.terminate()));
}

const bytes = readFileSync(target);
const hash = createHash('sha256').update(bytes).digest('hex');
console.log(`${target}\n${(bytes.length / 1e6).toFixed(2)} MB, sha256 ${hash}`);
