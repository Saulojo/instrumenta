import { fireEvent, render, screen, within } from '@testing-library/react';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { moveTab, TabStrip, type StripTab } from '.';

const initial: StripTab[] = [
  { id: 'process', label: 'Processo', href: '#process', pinned: true },
  { id: 'connection', label: 'Conexão', href: '#connection' },
  { id: 'monitor', label: 'Monitor', href: '#monitor' },
  { id: 'log', label: 'Log', href: '#log' },
];

const stripLabel = 'Abas da planta';

function Harness({ onSelect = vi.fn() }: { onSelect?: (id: string) => void }) {
  const [tabs, setTabs] = useState(initial);
  const [active, setActive] = useState('connection');
  return (
    <TabStrip
      label={stripLabel}
      tabs={tabs}
      activeId={active}
      onSelect={(id) => {
        onSelect(id);
        setActive(id);
      }}
      onClose={(id) => setTabs((list) => list.filter((tab) => tab.id !== id))}
      onMove={(id, to) => setTabs((list) => moveTab(list, id, to))}
    />
  );
}

function tabNames(): string[] {
  const nav = screen.getByRole('navigation', { name: stripLabel });
  return within(nav)
    .getAllByRole('link')
    .map((link) => link.textContent ?? '');
}

describe('moveTab', () => {
  it('move e nunca passa para antes das fixas nem move uma fixa', () => {
    expect(moveTab(initial, 'log', 1).map((t) => t.id)).toEqual([
      'process',
      'log',
      'connection',
      'monitor',
    ]);
    expect(moveTab(initial, 'monitor', 0).map((t) => t.id)).toEqual([
      'process',
      'monitor',
      'connection',
      'log',
    ]);
    expect(moveTab(initial, 'process', 3)).toEqual(initial);
  });
});

describe('TabStrip', () => {
  it('é uma navegação de links; a ativa tem aria-current e a fixa não fecha', () => {
    render(<Harness />);
    expect(tabNames()).toEqual(['Processo', 'Conexão', 'Monitor', 'Log']);
    expect(screen.getByRole('link', { name: 'Conexão' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('link', { name: 'Processo' })).not.toHaveAttribute('aria-current');
    expect(screen.queryByRole('button', { name: 'Fechar a aba Processo' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Fechar a aba Log' })).toBeInTheDocument();
  });

  it('clicar numa aba a seleciona sem recarregar a página', () => {
    const onSelect = vi.fn();
    render(<Harness onSelect={onSelect} />);
    const link = screen.getByRole('link', { name: 'Monitor' });
    const allowed = fireEvent.click(link);
    expect(allowed).toBe(false); // preventDefault: a planta troca a aba sem navegar
    expect(onSelect).toHaveBeenCalledWith('monitor');
    expect(link).toHaveAttribute('aria-current', 'page');
  });

  it('fechar uma aba passa o foco para a vizinha', () => {
    render(<Harness />);
    fireEvent.click(screen.getByRole('button', { name: 'Fechar a aba Monitor' }));
    expect(tabNames()).toEqual(['Processo', 'Conexão', 'Log']);
    expect(screen.getByRole('link', { name: 'Log' })).toHaveFocus();
  });

  it('Alt+Shift+setas movem a aba e mantêm o foco nela', () => {
    render(<Harness />);
    const log = screen.getByRole('link', { name: 'Log' });
    fireEvent.keyDown(log, { key: 'ArrowLeft', altKey: true, shiftKey: true });
    expect(tabNames()).toEqual(['Processo', 'Conexão', 'Log', 'Monitor']);
    expect(screen.getByRole('link', { name: 'Log' })).toHaveFocus();
    fireEvent.keyDown(screen.getByRole('link', { name: 'Conexão' }), {
      key: 'ArrowLeft',
      altKey: true,
      shiftKey: true,
    });
    expect(tabNames()[0]).toBe('Processo'); // não passa da fixa
  });

  it('o menu da aba (Shift+F10 ou botão direito) move e fecha', () => {
    render(<Harness />);
    fireEvent.keyDown(screen.getByRole('link', { name: 'Conexão' }), {
      key: 'F10',
      shiftKey: true,
    });
    const menu = screen.getByRole('menu', { name: 'Opções da aba Conexão' });
    expect(within(menu).getByRole('menuitem', { name: /Mover para a esquerda/ })).toHaveAttribute(
      'aria-disabled',
      'true',
    );
    fireEvent.click(within(menu).getByRole('menuitem', { name: /Mover para a direita/ }));
    expect(tabNames()).toEqual(['Processo', 'Monitor', 'Conexão', 'Log']);
    expect(screen.queryByRole('menu')).toBeNull();

    fireEvent.contextMenu(screen.getByRole('link', { name: 'Log' }));
    fireEvent.click(screen.getByRole('menuitem', { name: /Fechar a aba Log/ }));
    expect(tabNames()).toEqual(['Processo', 'Monitor', 'Conexão']);
  });

  it('a aba fixa não tem menu nem é arrastável', () => {
    render(<Harness />);
    fireEvent.contextMenu(screen.getByRole('link', { name: 'Processo' }));
    expect(screen.queryByRole('menu')).toBeNull();
    expect(screen.getByTestId('tab-process').closest('li')).toHaveAttribute('draggable', 'false');
    expect(screen.getByTestId('tab-log').closest('li')).toHaveAttribute('draggable', 'true');
  });
});
