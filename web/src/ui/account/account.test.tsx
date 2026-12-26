import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AccountDetails, PlantSummary, SessionResponse } from '../../net/contracts.generated';
import { ApiErrorCodes } from '../../net/contracts.generated';
import { failure, fakeApi, memberSession, noContent, visitorSession } from '../../net/fakeApi';
import { refreshSession, setSession } from '../../net/session';
import { welcome } from '../../net/testData';
import ptBR from '../../locales/pt-BR/translation.json';
import { accountsRetryMs, App } from '../App';
import { HomePage } from '../home/HomePage';
import { CreatePlantDialog } from '../scenarios/CreatePlantDialog';
import { GlobalBar } from '../shell/GlobalBar';
import { AccountPage } from './AccountPage';
import { ConfirmEmailPage, readEmailLink, ResetPasswordPage } from './EmailLinkPages';
import { LoginPage, returnPath } from './LoginPage';
import { MyPlantsPage } from './MyPlantsPage';

afterEach(() => {
  vi.unstubAllGlobals();
  act(() => setSession(null));
  window.history.replaceState(null, '', '/');
});

function start(session: SessionResponse, url = '/') {
  window.history.replaceState(null, '', url);
  setSession(session);
}

const type = (label: string | RegExp, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

describe('textos dos erros', () => {
  it('todo código de erro da API tem um texto', () => {
    const texts = ptBR.errors.api as Record<string, string>;
    // Estes dois só respondem a rotas que a página não usa (o pareamento da IHM vai pelo WebSocket).
    const unused: string[] = [ApiErrorCodes.pairingRequestNotFound, ApiErrorCodes.masterNotFound];
    expect(Object.values(ApiErrorCodes).filter((c) => !texts[c] && !unused.includes(c))).toEqual(
      [],
    );
  });
});

describe('barra global e início com contas', () => {
  it('visitante vê Entrar; quem tem conta vê Minhas plantas e o menu da conta', async () => {
    start(visitorSession);
    const { unmount } = render(<GlobalBar path="/" />);
    expect(screen.getByRole('link', { name: 'Entrar' })).toHaveAttribute('href', '/login');
    expect(screen.queryByRole('link', { name: 'Minhas plantas' })).toBeNull();
    unmount();

    start(memberSession);
    const calls = fakeApi({
      'POST /api/account/logout': noContent,
      'GET /api/account/session': { json: visitorSession },
    });
    render(<GlobalBar path="/plants" />);
    expect(screen.getByRole('link', { name: 'Minhas plantas' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    fireEvent.click(screen.getByRole('button', { name: 'Ana Souza' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Sair' }));
    expect(await screen.findByRole('link', { name: 'Entrar' })).toBeInTheDocument();
    expect(calls[0]?.route).toBe('POST /api/account/logout');
    expect(window.location.pathname).toBe('/');
  });

  it('num servidor sem contas, nada fala em entrar', () => {
    start({ accounts: 'disabled', emailEnabled: false, providers: [], account: null });
    render(
      <>
        <GlobalBar path="/" />
        <HomePage load={() => Promise.resolve([])} />
      </>,
    );
    expect(screen.queryByRole('link', { name: /Entrar/ })).toBeNull();
    expect(screen.getByText(/a planta dura até 60 minutos/)).toBeInTheDocument();
  });

  it('sem resposta do servidor, as contas ficam indisponíveis', async () => {
    vi.stubGlobal('fetch', () => Promise.reject(new TypeError('offline')));
    await act(() => refreshSession());
    render(<LoginPage />);
    expect(screen.getByRole('alert')).toHaveTextContent('As contas estão fora do ar');
  });
});

describe('contas fora do ar', () => {
  it('a página se recupera sozinha quando elas voltam', async () => {
    vi.useFakeTimers();
    try {
      const routes = {
        'GET /api/health': { json: { version: '0.1.0', serverTimeUtc: '2026-12-26' } },
        'GET /api/scenarios': { json: [] },
      };
      const unavailable = { ...visitorSession, accounts: 'unavailable', account: null };
      window.history.replaceState(null, '', '/login');
      fakeApi({ ...routes, 'GET /api/account/session': { json: unavailable } });
      render(<App />);
      await act(() => vi.advanceTimersByTimeAsync(0));
      expect(screen.getByRole('alert')).toHaveTextContent('As contas estão fora do ar');
      const calls = fakeApi({ ...routes, 'GET /api/account/session': { json: visitorSession } });
      await act(() => vi.advanceTimersByTimeAsync(accountsRetryMs));
      expect(screen.getByTestId('auth-submit')).toBeInTheDocument();
      // Recuperada, para de consultar.
      await act(() => vi.advanceTimersByTimeAsync(3 * accountsRetryMs));
      expect(calls.filter((c) => c.route === 'GET /api/account/session')).toHaveLength(1);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('entrar e criar conta (T13)', () => {
  it('entra com e-mail e senha e volta para onde estava', async () => {
    start(visitorSession, '/login?return=%2Fplants%2Fabc');
    const calls = fakeApi({
      'POST /api/account/login': noContent,
      'GET /api/account/session': { json: memberSession },
    });
    render(<LoginPage />);
    type('E-mail', 'ana@exemplo.org');
    type('Senha', 'uma senha boa');
    expect(screen.getByLabelText('Continuar conectado neste computador')).not.toBeChecked();
    fireEvent.click(screen.getByTestId('auth-submit'));
    await waitFor(() => expect(window.location.pathname).toBe('/plants/abc'));
    expect(calls[0]).toEqual({
      route: 'POST /api/account/login',
      body: { email: 'ana@exemplo.org', password: 'uma senha boa', remember: false },
    });
  });

  it('senha errada mostra o erro; e-mail por confirmar oferece outro link', async () => {
    start(visitorSession, '/login');
    let code = 'invalid-credentials';
    fakeApi({
      'POST /api/account/login': failure(401, code),
      'POST /api/account/resend-confirmation': { status: 202 },
    });
    render(<LoginPage />);
    type('E-mail', 'ana@exemplo.org');
    type('Senha', 'errada');
    fireEvent.click(screen.getByTestId('auth-submit'));
    expect(await screen.findByTestId('auth-error')).toHaveTextContent('E-mail ou senha incorretos');
    expect(screen.queryByRole('button', { name: 'Enviar outro link' })).toBeNull();

    code = 'email-not-confirmed';
    fakeApi({
      'POST /api/account/login': failure(403, code),
      'POST /api/account/resend-confirmation': { status: 202 },
    });
    fireEvent.click(screen.getByTestId('auth-submit'));
    fireEvent.click(await screen.findByRole('button', { name: 'Enviar outro link' }));
    expect(await screen.findByTestId('mail-sent')).toHaveTextContent('ana@exemplo.org');
  });

  it('cria a conta e pede para conferir o e-mail, sem dizer se ela já existia', async () => {
    start(visitorSession, '/login');
    const calls = fakeApi({ 'POST /api/account/register': { status: 202 } });
    render(<LoginPage />);
    fireEvent.click(screen.getByTestId('auth-sign-up'));
    type('Nome de exibição', 'Ana Souza');
    type('E-mail', 'ana@exemplo.org');
    type('Senha', 'uma senha boa');
    fireEvent.click(screen.getByTestId('auth-submit'));
    expect(await screen.findByTestId('mail-sent')).toHaveTextContent('Se ana@exemplo.org ainda');
    expect(calls[0]?.body).toEqual({
      email: 'ana@exemplo.org',
      displayName: 'Ana Souza',
      password: 'uma senha boa',
    });
  });

  it('o login social é um formulário POST, e o erro da volta aparece', () => {
    start(visitorSession, '/login?return=%2Fscenarios&error=external-email-in-use');
    render(<LoginPage />);
    const form = screen.getByRole('button', { name: 'Continuar com GitHub' }).closest('form');
    expect(form).toHaveAttribute('method', 'post');
    expect(form).toHaveAttribute('action', '/api/account/external/github?returnUrl=%2Fscenarios');
    expect(screen.getByTestId('auth-error')).toHaveTextContent('Já existe uma conta');
  });

  it('só volta para páginas deste site', () => {
    expect(returnPath('?return=%2Fplants%2Fx')).toBe('/plants/x');
    for (const bad of ['https://mau.example', '//mau.example', '/\\mau.example', 'x', '']) {
      expect(returnPath(`?return=${encodeURIComponent(bad)}`)).toBe('/plants');
    }
  });
});

describe('links dos e-mails', () => {
  it('confirma o e-mail com um clique e tira o código da barra de endereço', async () => {
    start(visitorSession, '/account/confirm-email#id=a1&code=c%2B1');
    const calls = fakeApi({ 'POST /api/account/confirm-email': noContent });
    render(<ConfirmEmailPage />);
    expect(window.location.hash).toBe('');
    expect(calls).toHaveLength(0);
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar o e-mail' }));
    expect(await screen.findByText(/Você já pode entrar/)).toBeInTheDocument();
    expect(calls[0]?.body).toEqual({ accountId: 'a1', code: 'c+1' });
  });

  it('um link vencido mostra o erro; um link cortado, o que fazer', async () => {
    start(visitorSession, '/account/reset-password#id=a1&code=c1');
    fakeApi({ 'POST /api/account/reset-password': failure(400, 'invalid-code') });
    const { unmount } = render(<ResetPasswordPage />);
    type('Senha nova', 'outra senha boa');
    fireEvent.click(screen.getByRole('button', { name: 'Salvar a senha' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Este link já foi usado ou venceu');
    unmount();
    render(<ResetPasswordPage />);
    expect(screen.getByRole('alert')).toHaveTextContent('incompleto');
    expect(readEmailLink('#id=a1')).toBeNull();
  });
});

const saved: PlantSummary = {
  ...welcome.plant,
  id: 'p-1',
  name: 'Bancada 3',
  saved: true,
  masters: ['200.18.4.42'],
};
const hibernated: PlantSummary = {
  ...saved,
  id: 'p-2',
  name: 'Ensaio PID',
  status: 'hibernated',
  masters: [],
};

describe('minhas plantas (T14)', () => {
  it('sem conta, leva a Entrar', async () => {
    start(visitorSession, '/plants');
    render(<MyPlantsPage />);
    await waitFor(() => expect(window.location.pathname).toBe('/login'));
    expect(window.location.search).toBe('?return=%2Fplants');
  });

  it('lista as plantas; hibernar só aparece na que está em execução', async () => {
    start(memberSession, '/plants');
    const calls = fakeApi({
      'GET /api/plants': { json: [saved, hibernated] },
      'POST /api/plants/p-1/hibernate': noContent,
    });
    render(<MyPlantsPage />);
    const rows = await screen.findAllByTestId('plant-row');
    expect(rows).toHaveLength(2);
    expect(rows[0]).toHaveTextContent('Bancada 3');
    expect(rows[0]).toHaveTextContent('Rodando');
    expect(rows[0]).toHaveTextContent('200.18.4.42');
    expect(rows[1]).toHaveTextContent('Hibernando');
    expect(screen.getByRole('link', { name: 'Abrir Ensaio PID' })).toHaveAttribute(
      'href',
      '/plants/p-2',
    );

    fireEvent.click(screen.getByTestId('plant-actions-p-2'));
    expect(screen.queryByRole('menuitem', { name: 'Hibernar agora' })).toBeNull();
    fireEvent.click(screen.getByTestId('plant-actions-p-1'));
    await act(async () => {
      fireEvent.click(screen.getByRole('menuitem', { name: 'Hibernar agora' }));
    });
    expect(calls.map((c) => c.route)).toEqual([
      'GET /api/plants',
      'POST /api/plants/p-1/hibernate',
      'GET /api/plants',
    ]);
  });

  it('renomeia, duplica e exclui, com confirmação', async () => {
    start(memberSession, '/plants');
    const calls = fakeApi({
      'GET /api/plants': { json: [saved] },
      'PUT /api/plants/p-1': failure(400, 'invalid-plant-name'),
      'POST /api/plants/p-1/duplicate': { status: 201, json: hibernated },
      'DELETE /api/plants/p-1': noContent,
    });
    render(<MyPlantsPage />);
    const choose = async (item: string) => {
      fireEvent.click(await screen.findByTestId('plant-actions-p-1'));
      fireEvent.click(screen.getByRole('menuitem', { name: item }));
    };

    // O erro fica no diálogo, ligado ao campo.
    await choose('Renomear…');
    type('Nome da planta', 'Outro nome');
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    expect(await screen.findByText(/um nome de até 80 caracteres/)).toBeInTheDocument();
    expect(screen.getByLabelText('Nome da planta')).toHaveAttribute('aria-invalid', 'true');
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));

    await choose('Duplicar…');
    expect(screen.getByLabelText('Nome da planta')).toHaveValue('Bancada 3 (cópia)');
    fireEvent.click(screen.getByRole('button', { name: 'Duplicar' }));
    await waitFor(() => expect(screen.queryByTestId('plant-name-dialog')).toBeNull());

    await choose('Excluir…');
    const dialog = screen.getByRole('dialog', { name: 'Excluir a planta?' });
    expect(dialog).toHaveTextContent('Bancada 3');
    expect(calls.some((c) => c.route.startsWith('DELETE'))).toBe(false);
    await act(async () => {
      fireEvent.click(within(dialog).getByRole('button', { name: 'Excluir' }));
    });
    expect(calls.filter((c) => !c.route.startsWith('GET'))).toEqual([
      { route: 'PUT /api/plants/p-1', body: { name: 'Outro nome' } },
      { route: 'POST /api/plants/p-1/duplicate', body: { name: 'Bancada 3 (cópia)' } },
      { route: 'DELETE /api/plants/p-1', body: null },
    ]);
  });

  it('mostra os ensaios, com o CSV de cada um', async () => {
    start(memberSession, '/plants');
    fakeApi({
      'GET /api/plants': { json: [saved] },
      'GET /api/plants/p-1/trials': {
        json: [
          {
            id: 't-1',
            startedUtc: '2026-12-26T12:00:00Z',
            endedUtc: null,
            startSeconds: 60,
            durationSeconds: 5,
            sizeBytes: 12_300,
          },
        ],
      },
    });
    render(<MyPlantsPage />);
    fireEvent.click(await screen.findByTestId('plant-actions-p-1'));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Ensaios gravados…' }));
    const trial = await screen.findByTestId('trial');
    expect(trial).toHaveTextContent('gravando');
    expect(trial).toHaveTextContent('13 kB');
    expect(within(trial).getByRole('link', { name: 'Baixar CSV' })).toHaveAttribute(
      'href',
      '/api/plants/p-1/trials/t-1',
    );
  });
});

describe('abrir planta com e sem conta (T04)', () => {
  const dialog = (create: () => Promise<PlantSummary>, onCreated = vi.fn()) => {
    render(
      <CreatePlantDialog
        scenarioId="caldeira"
        open
        onClose={() => {}}
        onCreated={onCreated}
        create={create}
      />,
    );
    return onCreated;
  };

  it('com conta, a planta tem nome', async () => {
    start(memberSession);
    const create = vi.fn(() => Promise.resolve(saved));
    dialog(create);
    expect(screen.queryByTestId('visitor-notice')).toBeNull();
    type('Nome da planta', 'Bancada 3');
    await act(async () => {
      fireEvent.click(screen.getByTestId('create-plant-submit'));
    });
    expect(create).toHaveBeenCalledWith('caldeira', {
      format: 'counts27648',
      unitId: 1,
      name: 'Bancada 3',
    });
  });

  it('o visitante vê o prazo e, se já tem uma planta, pode voltar a ela', async () => {
    start(visitorSession);
    const { ApiRequestError } = await import('../../net/api');
    fakeApi({ 'GET /api/plants': { json: [welcome.plant] } });
    const onCreated = dialog(() => Promise.reject(new ApiRequestError('visitor-plant-limit', 409)));
    expect(screen.getByTestId('visitor-notice')).toHaveTextContent('60 minutos');
    await act(async () => {
      fireEvent.click(screen.getByTestId('create-plant-submit'));
    });
    await act(async () => {
      fireEvent.click(screen.getByTestId('open-existing'));
    });
    expect(onCreated).toHaveBeenCalledWith(welcome.plant);
  });

  it('ou encerrá-la e abrir outra', async () => {
    start(visitorSession);
    const { ApiRequestError } = await import('../../net/api');
    const calls = fakeApi({
      'GET /api/plants': { json: [welcome.plant] },
      [`DELETE /api/plants/${welcome.plant.id}`]: noContent,
    });
    const create = vi
      .fn()
      .mockRejectedValueOnce(new ApiRequestError('visitor-plant-limit', 409))
      .mockResolvedValueOnce(saved);
    const onCreated = dialog(create);
    await act(async () => {
      fireEvent.click(screen.getByTestId('create-plant-submit'));
    });
    await act(async () => {
      fireEvent.click(screen.getByTestId('end-existing'));
    });
    expect(calls).toHaveLength(2);
    expect(onCreated).toHaveBeenCalledWith(saved);
  });
});

describe('página da conta', () => {
  const details: AccountDetails = {
    id: 'a1',
    email: 'ana@exemplo.org',
    displayName: 'Ana Souza',
    createdUtc: '2026-12-26T12:00:00Z',
    hasPassword: true,
    logins: ['github'],
  };

  it('mostra os serviços ligados e por ligar, e a exportação', async () => {
    start(memberSession, '/account');
    fakeApi({
      'GET /api/account': { json: details },
      'DELETE /api/account/logins/github': failure(409, 'last-login'),
    });
    render(<AccountPage />);
    expect(await screen.findByText('ana@exemplo.org')).toBeInTheDocument();
    expect(screen.getByTestId('export-account')).toHaveAttribute('href', '/api/account/export');
    const link = screen.getByRole('button', { name: 'Ligar Google' }).closest('form');
    expect(link).toHaveAttribute(
      'action',
      '/api/account/external/google?returnUrl=%2Faccount&link=true',
    );
    fireEvent.click(screen.getByRole('button', { name: 'Desligar GitHub' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('único modo de entrar');
  });

  it('exclui a conta só com a senha certa e volta ao início', async () => {
    start(memberSession, '/account');
    const routes = {
      'GET /api/account': { json: details },
      'GET /api/health': { json: { version: '0.1.0', serverTimeUtc: '2026-12-26' } },
      'GET /api/scenarios': { json: [] },
    };
    fakeApi({
      ...routes,
      'GET /api/account/session': { json: memberSession },
      'POST /api/account/delete': failure(400, 'wrong-password'),
    });
    render(<App />);
    fireEvent.click(await screen.findByTestId('delete-account'));
    type('Digite a sua senha para confirmar', 'errada');
    const dialog = screen.getByRole('dialog', { name: 'Excluir a conta?' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Excluir a conta' }));
    expect(await within(dialog).findByText('Senha incorreta.')).toBeInTheDocument();
    expect(window.location.pathname).toBe('/account');

    const calls = fakeApi({
      ...routes,
      'GET /api/account/session': { json: visitorSession },
      'POST /api/account/delete': noContent,
    });
    type('Digite a sua senha para confirmar', 'uma senha boa');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Excluir a conta' }));
    await waitFor(() => expect(window.location.pathname).toBe('/'));
    expect(calls[0]?.body).toEqual({ confirmation: 'uma senha boa' });
  });
});
