import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { cwd } from 'node:process';
import { render, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import * as components from '../src/design/components';
import * as processComponents from '../src/design/process';
import { Catalog } from './Catalog';

// Critério da D2: "O catálogo mostra todos os componentes nos dois temas".
describe('catálogo do sistema de design', () => {
  it('usa todos os componentes exportados por src/design/components e src/design/process', () => {
    const source = ['Catalog.tsx', 'processSections.tsx']
      .map((file) => readFileSync(join(cwd(), 'catalog', file), 'utf8'))
      .join('\n');
    const exported = Object.entries({ ...components, ...processComponents })
      .filter(([name, value]) => /^[A-Z]/.test(name) && typeof value === 'function')
      .map(([name]) => name);
    expect(exported.length).toBeGreaterThan(10);
    const missing = exported.filter((name) => !new RegExp(`<${name}[\\s>/]`).test(source));
    expect(missing).toEqual([]);
  });

  it('mostra cada seção no tema claro e no escuro', () => {
    const { container } = render(<Catalog />);
    const sections = [...container.querySelectorAll<HTMLElement>('section.catalog__section')];
    expect(sections.length).toBeGreaterThanOrEqual(9);
    for (const section of sections) {
      const id = section.getAttribute('id') ?? '';
      const light = within(section).getByTestId(`section-${id}-light`);
      const dark = within(section).getByTestId(`section-${id}-dark`);
      expect(light).toHaveAttribute('data-theme', 'light');
      expect(dark).toHaveAttribute('data-theme', 'dark');
      expect(light.childElementCount).toBe(dark.childElementCount);
    }
  });
});
