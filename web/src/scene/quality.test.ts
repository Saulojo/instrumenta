import { beforeEach, describe, expect, it } from 'vitest';
import { AutoQuality, loadQuality, qualityStorageKey, saveQuality } from './quality';

function run(auto: AutoQuality, fps: number, seconds: number) {
  const changes = [];
  for (let i = 0; i < fps * seconds; i++) {
    const level = auto.frame(1 / fps);
    if (level) changes.push(level);
  }
  return changes;
}

describe('qualidade gráfica', () => {
  beforeEach(() => window.localStorage.clear());

  it('fica guardada no navegador, e um valor desconhecido vira automática', () => {
    expect(loadQuality()).toBe('auto');
    saveQuality('low');
    expect(loadQuality()).toBe('low');
    window.localStorage.setItem(qualityStorageKey, 'ultra');
    expect(loadQuality()).toBe('auto');
  });

  it('automática fica na alta com a cena fluida', () => {
    expect(run(new AutoQuality(), 60, 20)).toEqual([]);
  });

  it('automática desce um nível por vez quando a cena fica lenta, até a baixa', () => {
    const auto = new AutoQuality();
    expect(run(auto, 25, 4)).toEqual(['medium']);
    expect(run(auto, 25, 30)).toEqual(['low']);
  });

  it('numa placa que mal dá conta, vai direto para a baixa, mesmo com menos de 2 quadros por segundo', () => {
    expect(run(new AutoQuality(), 10, 5)).toEqual(['low']);
    expect(run(new AutoQuality(), 1.3, 5)).toEqual(['low']);
  });

  it('não desce por causa de um quadro longo isolado', () => {
    const auto = new AutoQuality();
    run(auto, 60, 2);
    expect(auto.frame(3)).toBeNull();
    expect(run(auto, 60, 10)).toEqual([]);
  });
});
