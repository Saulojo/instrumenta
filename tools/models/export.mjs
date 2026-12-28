/**
 * Do .blend ao model.glb do cenário (D12, D107): exporta pelo Blender e comprime malhas (Meshopt) e texturas
 * (KTX2). O mesmo .blend gera sempre o mesmo arquivo, byte a byte.
 *
 *   npm run export -- caldeira                 → scenarios/caldeira/model.glb
 *   npm run export -- caldeira --rebuild       refaz antes o .blend a partir do build.py
 *   npm run export -- caldeira --out x.glb     grava noutro lugar (para comparar)
 *
 * O Blender é achado por BLENDER (caminho do programa), pela pasta padrão ou pela Steam.
 */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { NodeIO } from '@gltf-transform/core';
import {
  ALL_EXTENSIONS,
  EXTMeshoptCompression,
  KHRTextureBasisu,
} from '@gltf-transform/extensions';
import { dedup, getTextureColorSpace, prune, quantize, reorder, weld } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
import { encodeToKTX2 } from 'ktx2-encoder';
import { PNG } from 'pngjs';

const here = dirname(fileURLToPath(import.meta.url));
const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { rebuild: { type: 'boolean', default: false }, out: { type: 'string' } },
});
const scenario = positionals[0];
if (!scenario) throw new Error('Uso: npm run export -- <cenário> [--rebuild] [--out arquivo.glb]');

const blend = join(here, scenario, `${scenario}.blend`);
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
    { stdio: ['ignore', 'ignore', 'inherit'] },
  );
}

const temporary = mkdtempSync(join(tmpdir(), 'instrumenta-model-'));
try {
  if (values.rebuild) runBlender(['--python', join(here, scenario, 'build.py'), '--', blend]);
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
    weld(),
    reorder({ encoder: MeshoptEncoder, target: 'size' }),
    // Só as normais: quantizar posições mudaria a origem dos nós, que é o eixo de giro de discos e volantes.
    quantize({ pattern: /^NORMAL$/ }),
  );

  const textures = document.getRoot().listTextures();
  for (const texture of textures) {
    const srgb = getTextureColorSpace(texture) === 'srgb';
    if (texture.getMimeType() !== 'image/png') {
      throw new Error(`A textura ${texture.getName()} é ${texture.getMimeType()}; use PNG no Blender.`);
    }
    const encoded = await encodeToKTX2(texture.getImage(), {
      imageDecoder: (png) => {
        const { width, height, data } = PNG.sync.read(Buffer.from(png));
        return Promise.resolve({ width, height, data: new Uint8Array(data) });
      },
      isUASTC: true,
      needSupercompression: true,
      enableRDO: true,
      rdoQualityLevel: 1.5,
      generateMipmap: true,
      isPerceptual: srgb,
      isSetKTX2SRGBTransferFunc: srgb,
    });
    texture.setImage(encoded).setMimeType('image/ktx2').setURI('');
  }
  if (textures.length > 0) document.createExtension(KHRTextureBasisu).setRequired(true);
  document
    .createExtension(EXTMeshoptCompression)
    .setRequired(true)
    .setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });

  await io.write(target, document);
} finally {
  rmSync(temporary, { recursive: true, force: true });
}

const bytes = readFileSync(target);
const hash = createHash('sha256').update(bytes).digest('hex');
console.log(`${target}\n${(bytes.length / 1e6).toFixed(2)} MB, sha256 ${hash}`);
