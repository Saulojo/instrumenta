import type { Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';

/** Luzes que piscam no quadro: o fim do nome da malha no modelo (`…_led_run`). */
const kinds = ['run', 'link', 'dados'] as const;
export type LampKind = (typeof kinds)[number];

export interface Lamp {
  kind: LampKind;
  mesh: AbstractMesh;
  /** Onde ela fica, em metros. */
  center: Vector3;
}

/** Tipo da luz pelo nome da malha; nulo no que não pisca. */
export function lampKind(name: string): LampKind | null {
  return kinds.find((kind) => name.endsWith(`_led_${kind}`)) ?? null;
}

/** Número de 0 a 1, sempre o mesmo para o mesmo instante: tráfego irregular sem guardar estado. */
function noise(slot: number): number {
  const value = Math.sin(slot * 127.1) * 43758.5453;
  return value - Math.floor(value);
}

/**
 * Se a luz está acesa naquele instante, como numa remota de E/S em operação: RUN pisca a 1 Hz, LINK fica acesa e falha a
 * cada quadro de rede, e DADOS só acende enquanto há quadro.
 */
export function lampLit(kind: LampKind, seconds: number): boolean {
  if (kind === 'run') return seconds % 1 < 0.5;
  const busy = noise(Math.floor(seconds / 0.08)) < 0.45;
  return kind === 'dados' ? busy : !(busy && seconds % 0.08 < 0.04);
}

/** Mostra e esconde a parte acesa; por baixo dela, o modelo tem a luz apagada. */
export function blinkLamps(
  lamps: readonly { kind: LampKind; mesh: Pick<AbstractMesh, 'isVisible'> }[],
  seconds: number,
): void {
  for (const { kind, mesh } of lamps) mesh.isVisible = lampLit(kind, seconds);
}
