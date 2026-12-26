import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { WelcomeMessage } from '../../net/contracts.generated';
import { fakeApi, memberSession, noContent, visitorSession } from '../../net/fakeApi';
import { FakeSocket } from '../../net/fakeSocket';
import { setSession } from '../../net/session';
import { plantId, state, welcome } from '../../net/testData';
import { PlantPage } from './PlantPage';

/** A planta na IHM com as contas (Etapa 10): prazo do visitante (E08), planta salva, porta trocada e retomada. */

beforeEach(() => {
  FakeSocket.reset();
  window.localStorage.clear();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  act(() => setSession(null));
  window.history.replaceState(null, '', '/');
});

const saved: Partial<WelcomeMessage> = {
  plant: { ...welcome.plant, name: 'Bancada 3', saved: true },
};

function open(changes: Partial<WelcomeMessage> = {}): FakeSocket {
  render(<PlantPage plantId={plantId} storeOptions={{ createSocket: (u) => new FakeSocket(u) }} />);
  const socket = FakeSocket.last;
  act(() => {
    socket.open();
    socket.receive({ ...welcome, ...changes });
    socket.receive(state(1));
  });
  return socket;
}

const fatal = (code: string) => (socket: FakeSocket) =>
  act(() => socket.receive({ type: 'error', code, fatal: true }));

describe('planta de visitante (E08)', () => {
  it('mostra o tempo que resta e avisa aos 10 minutos, uma vez', () => {
    vi.useFakeTimers();
    setSession(visitorSession);
    open({ remainingSeconds: 11 * 60 + 1 });
    expect(screen.getByTestId('visitor-time')).toHaveTextContent('Visitante · 11 min restantes');
    expect(screen.queryByTestId('visitor-ending')).toBeNull();

    act(() => vi.advanceTimersByTime(62_000));
    const notice = screen.getByTestId('visitor-ending');
    expect(notice).toHaveTextContent('perto do fim');
    expect(screen.getByRole('link', { name: 'Entrar ou criar conta' })).toHaveAttribute(
      'href',
      '/login',
    );
    fireEvent.click(screen.getByRole('button', { name: 'Fechar aviso' }));
    expect(screen.queryByTestId('visitor-ending')).toBeNull();
  });

  it('no fim do prazo, diz o motivo', () => {
    setSession(visitorSession);
    fatal('visitor-time-over')(open({ remainingSeconds: 1 }));
    expect(
      screen.getByRole('heading', { name: 'O tempo da planta de visitante acabou' }),
    ).toBeInTheDocument();
  });

  it('uma planta que não se vê sem conta convida a entrar e voltar', () => {
    setSession(visitorSession);
    fatal('plant-not-found')(open());
    expect(screen.getByRole('link', { name: 'Entrar ou criar conta' })).toHaveAttribute(
      'href',
      `/login?return=${encodeURIComponent(`/plants/${plantId}`)}`,
    );
  });
});

describe('planta salva', () => {
  it('mostra o nome, sem prazo; renomear muda o nome na hora', async () => {
    setSession(memberSession);
    const calls = fakeApi({ [`PUT /api/plants/${plantId}`]: noContent });
    open(saved);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Bancada 3');
    expect(screen.queryByTestId('visitor-time')).toBeNull();
    expect(
      screen.getByRole('link', { name: 'Sair da planta para Minhas plantas' }),
    ).toHaveAttribute('href', '/plants');
    fireEvent.click(screen.getByTestId('plant-menu'));
    expect(screen.getByText(/ela hiberna em 30 minutos/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('menuitem', { name: 'Renomear planta…' }));
    fireEvent.change(screen.getByLabelText('Nome da planta'), { target: { value: 'PID novo' } });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    });
    expect(calls[0]?.body).toEqual({ name: 'PID novo' });
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('PID novo');
  });

  it('hibernar guarda a planta e volta a Minhas plantas', async () => {
    setSession(memberSession);
    window.history.replaceState(null, '', `/plants/${plantId}`);
    fakeApi({ [`POST /api/plants/${plantId}/hibernate`]: noContent });
    open(saved);
    fireEvent.click(screen.getByTestId('plant-menu'));
    await act(async () => {
      fireEvent.click(screen.getByRole('menuitem', { name: 'Hibernar agora' }));
    });
    expect(window.location.pathname).toBe('/plants');
  });

  it('avisa quando a porta Modbus mudou', () => {
    open({ ...saved, previousPort: 15001 });
    expect(screen.getByTestId('port-changed')).toHaveTextContent(
      'A porta Modbus mudou de 15001 para 15003.',
    );
    fireEvent.click(screen.getByRole('button', { name: 'Fechar aviso' }));
    expect(screen.queryByTestId('port-changed')).toBeNull();
  });

  it('hibernada em outra aba, oferece retomar', () => {
    setSession(memberSession);
    fatal('plant-ended')(open(saved));
    expect(screen.getByRole('heading', { name: 'A planta está hibernando' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Retomar' })).toBeInTheDocument();
  });

  it('se o cenário mudou, só recomeça do início quando a pessoa pede', async () => {
    setSession(memberSession);
    const calls = fakeApi({
      [`POST /api/plants/${plantId}/open`]: {
        status: 409,
        json: { code: 'account-running-limit' },
      },
    });
    fatal('plant-state-mismatch')(open());
    expect(screen.getByTestId('socket-error')).toHaveTextContent('O cenário mudou');
    expect(calls).toHaveLength(0);
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Recomeçar do início' }));
    });
    expect(calls[0]?.body).toEqual({ fromStart: true });
    expect(screen.getByText(/máximo de plantas em execução/)).toBeInTheDocument();
  });
});
