// @vitest-environment node
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { MeshoptCompression } from '@babylonjs/core/Meshes/Compression/meshoptCompression';
// Material padrão: sem material, uma malha não entra na colisão nem na procura do chão.
import '@babylonjs/core/Materials/standardMaterial';
import { Scene } from '@babylonjs/core/scene';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { runInThisContext } from 'node:vm';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { loadPlantModel, type PlantModel } from './plantModel';
import { Walker, type WalkInput } from './walker';

/**
 * Percursos fixos pelo modelo de verdade, sem placa de vídeo: ninguém atravessa equipamento, sai do prédio ou cai do
 * piso (critério da Etapa 14A).
 */
interface Decoder {
  ready: Promise<void>;
  decodeGltfBuffer: (
    target: Uint8Array,
    count: number,
    size: number,
    source: Uint8Array,
    mode: string,
    filter?: string,
  ) => void;
}

const ahead: WalkInput = { forward: 1, right: 0, run: false };
const running: WalkInput = { forward: 1, right: 0, run: true };
const platformHeight = 3.7;

let engine: NullEngine;
let scene: Scene;
let model: PlantModel;
let walker: Walker;

/** Caixas dos equipamentos em planta (x, z) e a altura até onde valem, com folga para o contato. */
const solids = [
  { name: 'fornalha', x: [-2.5, 2.5], z: [-1.6, 1.6], y: [0, 3.6] },
  { name: 'bomba', x: [-8.7, -7.3], z: [-2.95, -2.45], y: [0, 1.1] },
  { name: 'painel', x: [-9.95, -9.5], z: [3.8, 5.4], y: [0, 2] },
  { name: 'linha de vapor', x: [4.7, 9.8], z: [-0.1, 0.1], y: [0, 1.9] },
  { name: 'linha de gás', x: [-9.8, -3.2], z: [1.55, 1.65], y: [0, 1.8] },
] as const;

function insideSolid({ x, y, z }: Vector3): string | undefined {
  return solids.find(
    (s) => x > s.x[0] && x < s.x[1] && z > s.z[0] && z < s.z[1] && y >= s.y[0] - 0.1 && y < s.y[1],
  )?.name;
}

function expectInside(where: string): void {
  const { x, y, z } = walker.feet;
  const at = `${where}: ${x.toFixed(2)}, ${y.toFixed(2)}, ${z.toFixed(2)}`;
  expect(Math.abs(x), at).toBeLessThan(10);
  expect(z, at).toBeGreaterThan(-5);
  expect(z, at).toBeLessThan(7);
  expect(y, at).toBeGreaterThan(-0.1);
  expect(insideSolid(walker.feet), at).toBeUndefined();
}

/** Anda em linha reta a partir de um ponto, conferindo a cada quadro de 1/30 s. */
function walk(from: Vector3, to: Vector3, seconds: number, input = ahead): Vector3 {
  walker.place(from, to);
  for (let t = 0; t < seconds; t += 1 / 30) {
    walker.advance(1 / 30, input);
    expectInside(`de ${from.toString()} para ${to.toString()}`);
  }
  return walker.feet;
}

beforeAll(async () => {
  // O arquivo do decodificador é um script de navegador: roda aqui como lá e deixa a variável global dele.
  const script = createRequire(import.meta.url).resolve(
    '@babylonjs/core/assets/meshopt/meshopt_decoder.js',
  );
  runInThisContext(readFileSync(script, 'utf8'));
  const { MeshoptDecoder } = globalThis as unknown as { MeshoptDecoder: Decoder };
  await MeshoptDecoder.ready;
  const decode: MeshoptCompression['decodeGltfBufferAsync'] = (
    source,
    count,
    stride,
    mode,
    filter,
  ) => {
    const target = new Uint8Array(count * stride);
    MeshoptDecoder.decodeGltfBuffer(target, count, stride, source, mode, filter);
    return Promise.resolve(target);
  };
  vi.spyOn(MeshoptCompression, 'Default', 'get').mockReturnValue({
    decodeGltfBufferAsync: decode,
  } as MeshoptCompression);

  engine = new NullEngine();
  scene = new Scene(engine);
  const file = readFileSync(new URL('../../../scenarios/caldeira/model.glb', import.meta.url));
  model = await loadPlantModel(scene, new Uint8Array(file), { geometryOnly: true });
  walker = new Walker(scene);
});

afterAll(() => {
  walker.dispose();
  scene.dispose();
  engine.dispose();
});

describe('andar pela planta', () => {
  it('anda em piso livre à velocidade de quem caminha', () => {
    const end = walk(new Vector3(-6.5, 0, 5), new Vector3(0, 0, 5), 2);
    expect(end.x).toBeGreaterThan(-2.7);
    expect(end.x).toBeLessThan(-1.9);
    expect(end.y).toBeCloseTo(0, 1);
  });

  it('dá no mesmo com 144 ou com 15 quadros por segundo', () => {
    const ends = [144, 15].map((fps) => {
      walker.place(new Vector3(-6.5, 0, 5), new Vector3(0, 0, 4));
      for (let i = 0; i < fps * 2; i++) walker.advance(1 / fps, ahead);
      return walker.feet.clone();
    });
    expect(Vector3.Distance(ends[0] as Vector3, ends[1] as Vector3)).toBeLessThan(0.05);
  });

  it('para ao soltar as teclas', () => {
    walk(new Vector3(-6.5, 0, 5), new Vector3(0, 0, 5), 1);
    for (let i = 0; i < 30; i++) walker.advance(1 / 30, { forward: 0, right: 0, run: false });
    expect(walker.moving).toBe(false);
  });

  it('não atravessa a caldeira, nem correndo', () => {
    const end = walk(new Vector3(0, 0, 4.5), new Vector3(0, 0, -4), 4, running);
    expect(end.z).toBeGreaterThan(1.6);
  });

  it('correndo em 16 direções a partir de cada vista do térreo, fica dentro do prédio', () => {
    const ground = model.views.filter((view) => view.feet.y < 1);
    expect(ground.length).toBeGreaterThan(8);
    for (const { feet } of ground) {
      for (let k = 0; k < 16; k++) {
        const angle = (k * Math.PI) / 8;
        const to = feet.add(new Vector3(Math.sin(angle), 0, Math.cos(angle)));
        walk(feet, to, 5, running);
      }
    }
  });

  it('sobe a escada até a plataforma e não cai pelo guarda-corpo', () => {
    const top = walk(new Vector3(9, 0, 2.36), new Vector3(0, 0, 2.36), 5);
    expect(top.y).toBeGreaterThan(platformHeight - 0.1);
    const start = top.clone();
    for (let k = 0; k < 16; k++) {
      const angle = (k * Math.PI) / 8;
      walk(start, start.add(new Vector3(Math.sin(angle), 0, Math.cos(angle))), 3, running);
      // Só se desce pela escada, que começa em x = 3,9.
      if (walker.feet.x < 3.8) expect(walker.feet.y).toBeGreaterThan(platformHeight - 0.1);
    }
  });

  it('cai com a gravidade e para no piso', () => {
    walker.place(new Vector3(7, 3, 5), new Vector3(0, 3, 5));
    for (let i = 0; i < 60; i++) walker.advance(1 / 30, { forward: 0, right: 0, run: false });
    expect(walker.feet.y).toBeCloseTo(0, 2);
  });

  it('cada vista fica num lugar livre, sobre o chão', () => {
    for (const { id, feet, target } of model.views) {
      walker.place(feet, target);
      for (let i = 0; i < 30; i++) walker.advance(1 / 30, { forward: 0, right: 0, run: false });
      expect(Vector3.Distance(walker.feet, feet), id).toBeLessThan(0.15);
      expect(insideSolid(walker.feet), id).toBeUndefined();
    }
  });
});
