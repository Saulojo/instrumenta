import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { cwd } from 'node:process';
import { describe, expect, it } from 'vitest';
import { babylonGuiTheme, toPixels } from './babylon';
import { tokens } from './tokens';

/** Todas as strings e números folha de um objeto. */
function leaves(value: unknown): (string | number)[] {
  if (typeof value === 'string' || typeof value === 'number') return [value];
  if (value && typeof value === 'object') return Object.values(value).flatMap(leaves);
  return [];
}

describe('estilos do Babylon GUI (painéis 3D e VR)', () => {
  it('converte rem e px para pixels da textura', () => {
    expect(toPixels('1.5rem')).toBe(24);
    expect(toPixels('12px')).toBe(12);
    expect(toPixels(3)).toBe(3);
  });

  it.each(['light', 'dark'] as const)('no tema %s, toda cor vem dos tokens do tema', (theme) => {
    const style = babylonGuiTheme(theme);
    const palette = new Set<string>(Object.values(tokens.color[theme]));
    const colors = leaves(style).filter(
      (v): v is string => typeof v === 'string' && /^(#|rgb)/.test(v),
    );
    expect(colors.length).toBeGreaterThan(20);
    for (const color of colors) {
      expect(palette.has(color) || color.startsWith('rgb(0 0 0')).toBe(true);
    }
    expect(style.alarm[1].color).toBe(tokens.color[theme]['alarm-1']);
    expect(style.value.fontFamily).toBe(tokens.font['family-mono']);
    expect(style.target.vr).toBe(64);
    expect(style.panel.cornerRadius).toBe(12);
  });

  it('o arquivo não tem cor nem fonte própria (tudo pelos tokens)', () => {
    const source = readFileSync(join(cwd(), 'src', 'design', 'babylon.ts'), 'utf-8');
    expect(source).not.toMatch(/#[0-9a-f]{3,8}\b/i);
    expect(source).not.toMatch(/Plex|sans-serif|monospace/);
  });
});
