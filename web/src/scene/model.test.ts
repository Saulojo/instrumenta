// @vitest-environment node
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

interface Gltf {
  nodes: { name: string; mesh?: number }[];
  meshes: { primitives: { indices: number; attributes: Record<string, number> }[] }[];
  accessors: { count: number }[];
  images?: { mimeType: string }[];
  extensionsRequired: string[];
}

const file = readFileSync(new URL('../../../scenarios/caldeira/model.glb', import.meta.url));
const gltf = JSON.parse(file.subarray(20, 20 + file.readUInt32LE(12)).toString()) as Gltf;
const names = gltf.nodes.map((node) => node.name);
const triangles = gltf.nodes
  .filter((node) => node.mesh !== undefined && !node.name.startsWith('COL_'))
  .flatMap((node) => gltf.meshes[node.mesh ?? 0]?.primitives ?? [])
  .reduce((sum, primitive) => sum + (gltf.accessors[primitive.indices]?.count ?? 0) / 3, 0);

/** Tags da tabela da caldeira (descritivo) e as que a Etapa 14 acrescenta (D106 e instrumentos locais). */
const tags = [
  ...['P-101', 'FV-101', 'FV-102', 'FV-103', 'LT-101', 'PT-101', 'FT-101', 'FT-102'],
  ...['LSLL-101', 'LSHH-101', 'PSH-101', 'PSV-101', 'TB-101', 'Q-101'],
  ...['HV-101', 'HV-102', 'HV-103', 'HV-104', 'LG-101', 'PI-101'],
];

describe('model.glb da caldeira', () => {
  it('cabe no orçamento: até 20 MB e meta de 300 mil triângulos', () => {
    expect(file.length).toBeLessThan(20e6);
    expect(triangles).toBeGreaterThan(10_000);
    expect(triangles).toBeLessThanOrEqual(300_000);
  });

  it('tem malhas e texturas comprimidas', () => {
    expect(gltf.extensionsRequired).toEqual(
      expect.arrayContaining(['EXT_meshopt_compression', 'KHR_texture_basisu']),
    );
    expect(new Set(gltf.images?.map((image) => image.mimeType))).toEqual(new Set(['image/ktx2']));
  });

  it.each(tags)('tem %s', (tag) => {
    expect(names.some((name) => name.startsWith(`${tag}_`))).toBe(true);
  });

  it('segue a convenção de nomes, sem repetir', () => {
    expect(new Set(names).size).toBe(names.length);
    for (const name of names) expect(name).toMatch(/^[A-Z][A-Z0-9-]*_[A-Za-z0-9_-]+$/);
  });

  it('toda vista tem alvo, e existe a inicial', () => {
    const views = names.filter((n) => n.startsWith('VISTA_')).map((n) => n.slice(6));
    const targets = names.filter((n) => n.startsWith('ALVO_')).map((n) => n.slice(5));
    expect(views).toContain('inicio');
    expect(views.sort()).toEqual(targets.sort());
  });
});
