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
  { name: 'caldeira', x: [-2.25, 2.25], z: [-2.3, 1.0], y: [0, 3.6] },
  { name: 'bomba', x: [-8.6, -7.5], z: [-2.95, -2.45], y: [0, 1.0] },
  { name: 'painel', x: [-9.98, -9.75], z: [4.3, 4.9], y: [0, 2] },
  { name: 'mesa da sala', x: [-9.5, -6.9], z: [7.1, 7.8], y: [0, 1.4] },
  { name: 'linha de vapor', x: [4.7, 9.8], z: [-0.1, 0.1], y: [0, 1.9] },
  { name: 'linha de gás', x: [-9.8, -2.5], z: [1.55, 1.65], y: [0, 1.8] },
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
  expect(z, at).toBeLessThan(9);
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

// Milhares de passos com colisão: num computador lento (CI), um percurso passa dos 5 s do padrão.
vi.setConfig({ testTimeout: 30_000 });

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
    expect(end.z).toBeGreaterThan(1.3);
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

  it('entra na sala de controle pela porta aberta e não atravessa o vidro', () => {
    const inside = walk(new Vector3(-6, 0, 5.5), new Vector3(-6, 0, 9), 3);
    expect(inside.z).toBeGreaterThan(8.3);
    const outside = walk(new Vector3(-8.5, 0, 5.5), new Vector3(-8.5, 0, 9), 3, running);
    expect(outside.z).toBeLessThan(6.9);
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

  it('pula uns 40 cm, só a partir do chão, e volta ao mesmo lugar', () => {
    const still = { forward: 0, right: 0, run: false };
    walker.place(new Vector3(0, 0, 5), new Vector3(0, 0, 0));
    walker.advance(1 / 30, still);
    walker.jump();
    let top = 0;
    for (let i = 0; i < 40; i++) {
      walker.advance(1 / 30, still);
      if (i === 5) walker.jump();
      top = Math.max(top, walker.feet.y);
    }
    expect(top).toBeGreaterThan(0.35);
    expect(top).toBeLessThan(0.45);
    expect(walker.feet.y).toBeCloseTo(0, 2);
    expect(walker.moving).toBe(false);
  });

  it('correndo e pulando em 16 direções da plataforma, não passa do guarda-corpo', () => {
    const start = new Vector3(1.4, platformHeight, 2.3);
    for (let k = 0; k < 16; k++) {
      const angle = (k * Math.PI) / 8;
      walker.place(start, start.add(new Vector3(Math.sin(angle), 0, Math.cos(angle))));
      for (let i = 0; i < 90; i++) {
        walker.jump();
        walker.advance(1 / 30, running);
        // Voltando da escada, a altura acompanha a rampa com um pequeno atraso.
        if (walker.feet.x < 3.8) expect(walker.feet.y).toBeGreaterThan(platformHeight - 0.2);
      }
    }
  });

  /** Degrau `k` de 0 (pé) a 1 (topo): x e altura do piso da escada, que tem 1 m de largura em volta de z = 2,36. */
  const stair = (k: number) => ({ x: 8.3 - 4.4 * k, y: platformHeight * k });

  it('de dentro da escada, ninguém atravessa o corrimão, nem correndo e pulando', () => {
    for (let k = 0.1; k <= 0.95; k += 0.05) {
      const { x, y } = stair(k);
      const from = new Vector3(x, y, 2.36);
      for (const side of [-1, 1]) {
        for (const lean of [-0.5, 0, 0.5]) {
          walker.place(from, from.add(new Vector3(lean, 0, side)));
          for (let i = 0; i < 60; i++) {
            if (i % 20 === 0) walker.jump();
            walker.advance(1 / 30, running);
            // Fora do pé e do topo, só se sai da escada pelas pontas.
            if (walker.feet.x > 4 && walker.feet.x < 8.2) {
              expect(Math.abs(walker.feet.z - 2.36), `degrau ${k.toFixed(2)}`).toBeLessThan(0.45);
            }
          }
        }
      }
    }
  });

  it('de fora, ninguém entra na escada pelo lado nem fica preso nela', () => {
    for (let x = 4.2; x <= 8.2; x += 0.2) {
      for (const side of [-1, 1]) {
        const from = new Vector3(x, 0, 2.36 + side * 1.4);
        const back = from.add(new Vector3(0, 0, side));
        walker.place(from, new Vector3(x, 0, 2.36));
        for (let i = 0; i < 60; i++) {
          if (i % 20 === 0) walker.jump();
          walker.advance(1 / 30, running);
          expect(walker.feet.y, `x = ${x.toFixed(1)}`).toBeLessThan(0.5);
        }
        // Dá meia-volta e sai andando.
        const stuck = walker.feet.clone();
        walker.place(stuck, back.add(new Vector3(0, 0, side * 5)));
        for (let i = 0; i < 30; i++) walker.advance(1 / 30, ahead);
        expect(Vector3.Distance(walker.feet, stuck), `x = ${x.toFixed(1)}`).toBeGreaterThan(0.6);
      }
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
