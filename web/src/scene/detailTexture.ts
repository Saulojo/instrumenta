import { Constants } from '@babylonjs/core/Engines/constants';
import { RawTexture } from '@babylonjs/core/Materials/Textures/rawTexture';
import type { Scene } from '@babylonjs/core/scene';

const size = 256;

/** Ruído que se repete nas bordas, de 0 a 1, com `cells` células por lado. */
function noise(cells: number, seed: number): Float32Array {
  const random = (x: number, y: number) => {
    const value = Math.sin((x % cells) * 127.1 + (y % cells) * 311.7 + seed * 74.7) * 43758.5453;
    return value - Math.floor(value);
  };
  const smooth = (t: number) => t * t * (3 - 2 * t);
  const result = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = (x / size) * cells;
      const v = (y / size) * cells;
      const [i, j] = [Math.floor(u), Math.floor(v)];
      const [s, t] = [smooth(u - i), smooth(v - j)];
      const top = random(i, j) * (1 - s) + random(i + 1, j) * s;
      const bottom = random(i, j + 1) * (1 - s) + random(i + 1, j + 1) * s;
      result[y * size + x] = top * (1 - t) + bottom * t;
    }
  }
  return result;
}

/**
 * Textura fina de perto (casca da tinta, grão do metal fundido): sem ela, a foto do material fica lisa a menos de um
 * metro. Canais do Babylon: tom em R, normal em A (x) e G (y), rugosidade em B.
 */
export function createDetailTexture(scene: Scene): RawTexture {
  const layers = [12, 28, 60, 120].map((cells, i) => noise(cells, i + 1));
  const weights = [0.3, 0.3, 0.25, 0.15];
  const height = (x: number, y: number) => {
    const index = ((y + size) % size) * size + ((x + size) % size);
    return layers.reduce((sum, layer, i) => sum + (layer[index] ?? 0) * (weights[i] ?? 0), 0);
  };
  const data = new Uint8Array(size * size * 4);
  const byte = (value: number) => Math.round(Math.min(1, Math.max(0, value)) * 255);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const at = (y * size + x) * 4;
      const h = height(x, y);
      data[at] = byte(0.5 + (h - 0.5) * 0.8);
      data[at + 1] = byte(0.5 + (height(x, y - 1) - height(x, y + 1)) * 1.6);
      data[at + 2] = byte(0.5 + (h - 0.5) * 0.9);
      data[at + 3] = byte(0.5 + (height(x - 1, y) - height(x + 1, y)) * 1.6);
    }
  }
  const texture = new RawTexture(
    data,
    size,
    size,
    Constants.TEXTUREFORMAT_RGBA,
    scene,
    true,
    false,
    Constants.TEXTURE_TRILINEAR_SAMPLINGMODE,
  );
  texture.name = 'detalhe';
  texture.uScale = 5;
  texture.vScale = 5;
  return texture;
}
