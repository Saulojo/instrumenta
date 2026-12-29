import { describe, expect, it } from 'vitest';
import { blinkLamps, lampKind, lampLit, type LampKind } from './lamps';

/** Fração do tempo acesa e número de trocas em 20 s, a 60 quadros por segundo. */
function watch(kind: LampKind) {
  const states = Array.from({ length: 1200 }, (_, i) => lampLit(kind, i / 60));
  return {
    lit: states.filter(Boolean).length / states.length,
    changes: states.filter((state, i) => i > 0 && state !== states[i - 1]).length,
  };
}

describe('luzes do quadro', () => {
  it('reconhece pelo nome só as que piscam', () => {
    expect(lampKind('PAINEL_caixa_led_run')).toBe('run');
    expect(lampKind('PAINEL_caixa_led_dados')).toBe('dados');
    expect(lampKind('PAINEL_porta_led')).toBeNull();
    expect(lampKind('PAINEL_caixa')).toBeNull();
  });

  it('RUN pisca a 1 Hz, metade do tempo acesa', () => {
    const { lit, changes } = watch('run');
    expect(lit).toBeCloseTo(0.5, 1);
    expect(changes).toBe(39);
  });

  it('LINK fica quase sempre acesa, e DADOS pisca irregular', () => {
    expect(watch('link').lit).toBeGreaterThan(0.6);
    expect(watch('link').lit).toBeLessThan(0.95);
    expect(watch('dados').lit).toBeGreaterThan(0.25);
    expect(watch('dados').lit).toBeLessThan(0.65);
    expect(watch('dados').changes).toBeGreaterThan(60);
  });

  it('liga e desliga a malha', () => {
    const mesh = { isVisible: true };
    blinkLamps([{ kind: 'run', mesh }], 0.7);
    expect(mesh.isVisible).toBe(false);
    blinkLamps([{ kind: 'run', mesh }], 1.1);
    expect(mesh.isVisible).toBe(true);
  });
});
