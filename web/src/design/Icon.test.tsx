import { render, screen } from '@testing-library/react';
import { House } from 'lucide-react';
import { describe, expect, it } from 'vitest';
import { Icon } from './Icon';

describe('Icon', () => {
  it('é decorativo por padrão, com 20 px e traço de 2 px', () => {
    const { container } = render(<Icon icon={House} />);
    const svg = container.querySelector('svg');
    expect(svg).toHaveAttribute('aria-hidden', 'true');
    expect(svg).toHaveAttribute('width', '20');
    expect(svg).toHaveAttribute('stroke-width', '2');
    expect(svg).toHaveAttribute('stroke', 'currentColor');
  });

  it('com nome acessível, vira imagem com esse nome', () => {
    const label = 'Início';
    render(<Icon icon={House} size={16} label={label} />);
    const img = screen.getByRole('img', { name: label });
    expect(img).toHaveAttribute('width', '16');
    expect(img).not.toHaveAttribute('aria-hidden');
  });
});
