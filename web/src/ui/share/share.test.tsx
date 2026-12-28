import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { StrictMode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PlantSummary, SharingResponse, WelcomeMessage } from '../../net/contracts.generated';
import { failure, fakeApi, memberSession, noContent, visitorSession } from '../../net/fakeApi';
import { FakeSocket } from '../../net/fakeSocket';
import { setSession } from '../../net/session';
import { logEntry, plantId, settings, state, welcome } from '../../net/testData';
import { MyPlantsPage } from '../account/MyPlantsPage';
import { PlantPage } from '../plant/PlantPage';
import { JoinPage } from './JoinPage';
import { ShareDialog } from './ShareDialog';

/** Etapa 11 na IHM: compartilhar, entrar com código, convites, presença e conflito entre mestres. */

const me = memberSession.account?.id ?? '';

beforeEach(() => {
  FakeSocket.reset();
  window.localStorage.clear();
  window.sessionStorage.clear();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  act(() => setSession(null));
  window.history.replaceState(null, '', '/');
});

const sharing: SharingResponse = {
  mine: true,
  people: [
    { accountId: me, name: 'Ana Souza', owner: true, you: true },
    { accountId: 'bia', name: 'Bia Lima', owner: false, you: false },
  ],
  invites: [
    {
      id: 'i-1',
      code: '4K9T-TQ2H',
      email: null,
      singleUse: true,
      createdBy: 'Ana Souza',
      createdUtc: '2026-12-28T12:00:00Z',
      expiresUtc: '2026-12-29T12:00:00Z',
    },
    {
      id: 'i-2',
      code: null,
      email: null,
      singleUse: true,
      createdBy: 'Bia Lima',
      createdUtc: '2026-12-28T12:00:00Z',
      expiresUtc: '2027-01-04T12:00:00Z',
    },
  ],
  maxPeople: 20,
};

const click = (element: HTMLElement) => act(async () => void fireEvent.click(element));

describe('compartilhar (T15)', () => {
  const show = (present: string[] = []) =>
    render(
      <ShareDialog plantId="p-1" plantName="Bancada 3" present={present} onClose={() => {}} />,
    );

  it('mostra as pessoas, quem está na planta e os convites, sem o e-mail que outro convidou', async () => {
    fakeApi({ 'GET /api/plants/p-1/sharing': { json: sharing } });
    show(['bia']);
    const people = await screen.findAllByTestId('share-person');
    expect(people[0]).toHaveTextContent('Ana Souza (você) criou a planta');
    expect(people[0]).not.toHaveTextContent('na planta agora');
    expect(people[1]).toHaveTextContent('Bia Lima na planta agora');
    expect(screen.getByTestId('share-email')).toHaveTextContent('Convite por e-mail de Bia Lima');
    expect(screen.getByTestId('share-code')).toHaveTextContent('4K9T-TQ2H');
    expect(screen.getByTestId('share-code')).toHaveTextContent('1 uso · vale até');
  });

  it('cria um código com os usos e a validade escolhidos, copia o link e revoga', async () => {
    const calls = fakeApi({
      'GET /api/plants/p-1/sharing': { json: sharing },
      'POST /api/plants/p-1/codes': { status: 201, json: sharing.invites[0] },
      'DELETE /api/plants/p-1/invites/i-1': noContent,
    });
    const writeText = vi.fn(() => Promise.resolve());
    vi.stubGlobal('navigator', { ...window.navigator, clipboard: { writeText } });
    show();
    await screen.findByTestId('share-code');
    fireEvent.click(screen.getByTestId('share-uses-many'));
    fireEvent.change(screen.getByLabelText('Validade'), { target: { value: 'revoked' } });
    await click(screen.getByTestId('share-generate'));
    await click(screen.getByRole('button', { name: 'Copiar link' }));
    expect(writeText).toHaveBeenCalledWith(`${window.location.origin}/join#4K9T-TQ2H`);
    expect(screen.getByText('Link copiado')).toBeInTheDocument();
    await click(screen.getByRole('button', { name: 'Revogar o código 4K9T-TQ2H' }));
    expect(calls.filter((c) => !c.route.startsWith('GET'))).toEqual([
      { route: 'POST /api/plants/p-1/codes', body: { singleUse: false, validity: 'revoked' } },
      { route: 'DELETE /api/plants/p-1/invites/i-1', body: null },
    ]);
  });

  it('convida por e-mail com uma resposta que não diz se há conta, e mostra o erro no campo', async () => {
    const routes = { 'GET /api/plants/p-1/sharing': { json: sharing } };
    fakeApi({ ...routes, 'POST /api/plants/p-1/email-invites': { status: 202 } });
    show();
    const email = await screen.findByLabelText('Convidar por e-mail');
    fireEvent.change(email, { target: { value: 'caio@exemplo.org' } });
    await click(screen.getByRole('button', { name: 'Convidar' }));
    expect(screen.getByTestId('invite-sent')).toHaveTextContent(
      'Convite registrado para caio@exemplo.org. Se houver uma conta',
    );
    expect(email).toHaveValue('');

    fakeApi({ ...routes, 'POST /api/plants/p-1/email-invites': failure(400, 'invite-own-email') });
    fireEvent.change(email, { target: { value: 'ana@exemplo.org' } });
    await click(screen.getByRole('button', { name: 'Convidar' }));
    expect(screen.getByText('Este é o seu próprio e-mail.')).toBeInTheDocument();
    expect(email).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByTestId('invite-sent')).toBeEmptyDOMElement();
  });

  it('só quem criou remove pessoas, depois de confirmar', async () => {
    fakeApi({ 'GET /api/plants/p-1/sharing': { json: { ...sharing, mine: false } } });
    const guest = show();
    await screen.findAllByTestId('share-person');
    expect(screen.queryByRole('button', { name: /^Remover/ })).toBeNull();
    guest.unmount();

    const calls = fakeApi({
      'GET /api/plants/p-1/sharing': { json: sharing },
      'DELETE /api/plants/p-1/people/bia': noContent,
    });
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'Remover Bia Lima' }));
    const confirm = screen.getByTestId('remove-person-dialog');
    expect(confirm).toHaveTextContent('Os códigos ativos da planta também deixam de valer');
    expect(calls.some((c) => c.route.startsWith('DELETE'))).toBe(false);
    await click(within(confirm).getByRole('button', { name: 'Remover' }));
    expect(calls.some((c) => c.route === 'DELETE /api/plants/p-1/people/bia')).toBe(true);
  });
});

describe('link de convite (/join)', () => {
  it('tira o código do endereço e entra só com um clique', async () => {
    setSession(memberSession);
    window.history.replaceState(null, '', '/join#4K9T-TQ2H');
    const calls = fakeApi({
      'POST /api/invites/redeem': { json: { kind: 'plant', id: 'p-9', name: 'Bancada 3' } },
    });
    render(<JoinPage />, { wrapper: StrictMode });
    expect(window.location.href).not.toContain('4K9T');
    expect(screen.getByTestId('join-code')).toHaveValue('4K9T-TQ2H');
    expect(calls).toHaveLength(0);
    await click(screen.getByTestId('join-submit'));
    expect(calls).toEqual([{ route: 'POST /api/invites/redeem', body: { code: '4K9T-TQ2H' } }]);
    expect(window.location.pathname).toBe('/plants/p-9');
  });

  it('sem conta, leva a Entrar sem o código no endereço, e ele espera na volta', async () => {
    setSession(visitorSession);
    window.history.replaceState(null, '', '/join#4K9T-TQ2H');
    const page = render(<JoinPage />, { wrapper: StrictMode });
    await waitFor(() => expect(window.location.pathname).toBe('/login'));
    expect(window.location.search).toBe('?return=%2Fjoin');
    page.unmount();

    window.history.replaceState(null, '', '/join');
    act(() => setSession(memberSession));
    render(<JoinPage />, { wrapper: StrictMode });
    expect(screen.getByTestId('join-code')).toHaveValue('4K9T-TQ2H');
    expect(window.sessionStorage).toHaveLength(0);
  });

  it('um convite que não vale mais fica na página, com o motivo', async () => {
    setSession(memberSession);
    window.history.replaceState(null, '', '/join#4K9T-TQ2H');
    fakeApi({ 'POST /api/invites/redeem': failure(404, 'invite-not-found') });
    render(<JoinPage />);
    await click(screen.getByTestId('join-submit'));
    expect(screen.getByText(/Este convite não vale mais/)).toBeInTheDocument();
    expect(window.location.pathname).toBe('/join');
  });
});

describe('minhas plantas, com as de outros', () => {
  const mine: PlantSummary = { ...welcome.plant, id: 'p-1', name: 'Bancada 3', saved: true };
  const theirs: PlantSummary = {
    ...mine,
    id: 'p-2',
    name: 'Grupo do TCC',
    mine: false,
    people: 4,
    ownerName: 'Lucas Moreira',
  };

  it('separa as compartilhadas, diz de quem são e deixa sair, mas não excluir', async () => {
    act(() => setSession(memberSession));
    const calls = fakeApi({
      'GET /api/plants': { json: [mine, theirs] },
      'GET /api/invites': { json: [] },
      [`DELETE /api/plants/p-2/people/${me}`]: noContent,
    });
    render(<MyPlantsPage />);
    expect(await screen.findByTestId('plant-row')).toHaveTextContent('só você');
    fireEvent.click(screen.getByTestId('filter-shared'));
    const row = screen.getByTestId('plant-row');
    expect(row).toHaveTextContent('Grupo do TCC');
    expect(row).toHaveTextContent('de Lucas Moreira');
    expect(row).toHaveTextContent('você e mais 3');
    fireEvent.click(screen.getByTestId('plant-actions-p-2'));
    expect(screen.queryByRole('menuitem', { name: 'Excluir…' })).toBeNull();
    fireEvent.click(screen.getByRole('menuitem', { name: 'Sair da planta…' }));
    await click(
      within(screen.getByTestId('leave-plant-dialog')).getByRole('button', { name: 'Sair' }),
    );
    expect(calls.some((c) => c.route === `DELETE /api/plants/p-2/people/${me}`)).toBe(true);
  });

  it('mostra os convites recebidos para aceitar ou recusar', async () => {
    act(() => setSession(memberSession));
    const calls = fakeApi({
      'GET /api/plants': { json: [] },
      'GET /api/invites': {
        json: [{ id: 'i-1', plantName: 'Grupo do TCC', invitedBy: 'Lucas', expiresUtc: null }],
      },
      'POST /api/invites/i-1/decline': noContent,
      'POST /api/invites/i-1/accept': { json: { plantId: 'p-2', name: 'Grupo do TCC' } },
    });
    render(<MyPlantsPage />);
    const invite = await screen.findByTestId('received-invite');
    expect(invite).toHaveTextContent('Lucas convidou você para a planta Grupo do TCC.');
    await click(within(invite).getByRole('button', { name: 'Recusar' }));
    await click(within(invite).getByRole('button', { name: 'Aceitar' }));
    expect(calls.filter((c) => c.route.startsWith('POST')).map((c) => c.route)).toEqual([
      'POST /api/invites/i-1/decline',
      'POST /api/invites/i-1/accept',
    ]);
    expect(window.location.pathname).toBe('/plants/p-2');
  });
});

describe('na planta com outras pessoas', () => {
  const saved: Partial<WelcomeMessage> = {
    plant: { ...welcome.plant, name: 'Bancada 3', saved: true, people: 2 },
  };
  function open(changes: Partial<WelcomeMessage> = saved): FakeSocket {
    render(
      <PlantPage plantId={plantId} storeOptions={{ createSocket: (u) => new FakeSocket(u) }} />,
    );
    const socket = FakeSocket.last;
    act(() => {
      socket.open();
      socket.receive({ ...welcome, ...changes });
      socket.receive(state(1));
    });
    return socket;
  }
  const person = (name: string | null, you = false) => ({
    accountId: name,
    name,
    you,
    observing: false,
  });

  it('diz quem está na planta quando há mais alguém', () => {
    act(() => setSession(memberSession));
    const socket = open();
    act(() => socket.receive({ type: 'presence', people: [person('Ana', true)] }));
    expect(screen.queryByTestId('present')).toBeNull();
    act(() => socket.receive({ type: 'presence', people: [person('Bia'), person('Ana', true)] }));
    expect(screen.getByTestId('present')).toHaveTextContent('Na planta: você e Bia');
    const crowd = ['Bia', 'Caio', 'Duda', 'Eva'].map((n) => person(n));
    act(() => socket.receive({ type: 'presence', people: [...crowd, person('Ana', true)] }));
    expect(screen.getByTestId('present')).toHaveTextContent('você, Bia, Caio e mais 2');
    expect(screen.getByTestId('present')).toHaveAttribute('title', 'você, Bia, Caio, Duda e Eva');
  });

  it('avisa do conflito em qualquer aba e marca a linha no monitor', () => {
    const socket = open();
    act(() =>
      socket.receive({
        type: 'conflicts',
        conflicts: [
          {
            area: 'holding-register',
            address: 0,
            classicAddress: 40001,
            signal: 'FV-101_command',
            writers: ['10.0.0.5', '10.0.0.6'],
            sinceUtc: '2026-12-28T12:00:00Z',
          },
        ],
      }),
    );
    const notice = screen.getByTestId('write-conflict');
    expect(notice).toHaveTextContent('FV-101 · Comando da válvula de água: 10.0.0.5 e 10.0.0.6');
    act(() => socket.receive({ type: 'conflicts', conflicts: [] }));
    expect(screen.queryByTestId('write-conflict')).toBeNull();
  });

  it('o visitante não compartilha; quem tem conta, sim', async () => {
    act(() => setSession(memberSession));
    fakeApi({ [`GET /api/plants/${plantId}/sharing`]: { json: sharing } });
    open();
    fireEvent.click(screen.getByTestId('share'));
    expect(await screen.findByRole('dialog', { name: 'Compartilhar “Bancada 3”' })).toBeVisible();
    act(() => setSession(visitorSession));
    open({});
    expect(screen.queryAllByTestId('share')).toHaveLength(0);
  });

  it('uma configuração mudada por outra pessoa não apaga o que ainda não foi aplicado', () => {
    window.history.replaceState(null, '', '/#settings');
    const socket = open();
    act(() => socket.receive(settings()));
    fireEvent.change(screen.getByTestId('settings-unit-id'), { target: { value: '17' } });
    act(() => socket.receive(settings({ format: 'float32', watchdogTimeoutSeconds: 5 })));
    expect(screen.getByTestId('settings-format-float32')).toBeChecked();
    expect(screen.getByTestId('settings-unit-id')).toHaveValue('17');
    fireEvent.click(screen.getByTestId('settings-apply'));
    // Só vai o que esta pessoa mudou: a mudança da outra não é desfeita.
    expect(socket.sent.at(-1)).toMatchObject({
      type: 'updateSettings',
      unitId: 17,
      format: null,
      watchdogTimeoutSeconds: null,
    });
  });

  it('mostra o nome novo que outra pessoa deu à planta', () => {
    const socket = open();
    const entry = logEntry(1, 'plant-renamed', { name: 'Nossa bancada', author: 'Bia' });
    act(() => socket.receive({ type: 'log', entries: [entry], reset: true }));
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Nossa bancada');
  });

  it('quem perde o acesso vê o motivo e não um convite a recarregar', () => {
    act(() => setSession(memberSession));
    const socket = open();
    act(() => socket.receive({ type: 'error', code: 'access-removed', fatal: true }));
    expect(
      screen.getByRole('heading', { name: 'Você não tem mais acesso a esta planta' }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Recarregar a página' })).toBeNull();
    expect(screen.getByRole('link', { name: 'Minhas plantas' })).toBeInTheDocument();
  });
});
