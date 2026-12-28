import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AboutPage, shortVersion } from './AboutPage';
import { SignalLoop, stepMs } from './SignalLoop';

const openStep = () => screen.getByRole('button', { expanded: true }).textContent;

describe('sobre (T27)', () => {
  it('diz quem faz e mostra a versão curta', async () => {
    render(
      <AboutPage
        load={() =>
          Promise.resolve({ version: '0.1.0+5a27c6a7aaaaaaaa', serverTimeUtc: '2026-12-28' })
        }
      />,
    );
    expect(screen.getByText(/\(FEELT\) da Universidade Federal de Uberlândia/)).toBeVisible();
    expect(await screen.findByTestId('about-version')).toHaveTextContent('Versão 0.1.0 (5a27c6a7)');
  });

  it('sem o servidor, a página continua inteira', () => {
    render(<AboutPage load={() => Promise.reject(new Error('offline'))} />);
    expect(screen.getByRole('heading', { name: 'Quem faz' })).toBeInTheDocument();
    expect(screen.queryByTestId('about-version')).toBeNull();
  });

  it('a versão sem commit fica como está', () => {
    expect(shortVersion('0.1.0')).toBe('0.1.0');
  });
});

describe('o caminho de um sinal', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());
  const wait = (ms: number) => act(() => vi.advanceTimersByTime(ms));

  it('abre um passo por vez, no clique', () => {
    render(<SignalLoop />);
    expect(openStep()).toContain('O transmissor mede');
    fireEvent.click(screen.getByRole('button', { name: 'O seu controlador decide' }));
    expect(openStep()).toContain('O seu controlador decide');
  });

  it('toca uma volta e para no fim', () => {
    render(<SignalLoop />);
    fireEvent.click(screen.getByRole('button', { name: 'Ver a volta completa' }));
    for (const title of ['O Modbus leva', 'O seu controlador', 'A válvula age']) {
      wait(stepMs);
      expect(openStep()).toContain(title);
    }
    wait(stepMs * 3);
    expect(openStep()).toContain('A válvula age');
    expect(screen.getByRole('button', { name: 'Ver a volta completa' })).toBeInTheDocument();
  });

  it('pausa no botão e quando a pessoa escolhe um passo', () => {
    render(<SignalLoop />);
    fireEvent.click(screen.getByRole('button', { name: 'Ver a volta completa' }));
    fireEvent.click(screen.getByRole('button', { name: 'Pausar' }));
    wait(stepMs * 2);
    expect(openStep()).toContain('O transmissor mede');

    fireEvent.click(screen.getByRole('button', { name: 'Ver a volta completa' }));
    fireEvent.click(screen.getByRole('button', { name: 'O Modbus leva o valor' }));
    wait(stepMs * 2);
    expect(openStep()).toContain('O Modbus leva o valor');
  });
});
