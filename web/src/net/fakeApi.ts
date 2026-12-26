import { vi } from 'vitest';
import type { SessionResponse } from './contracts.generated';

/** Pedido recebido pela API falsa. */
export interface FakeCall {
  /** Método e caminho, com a consulta (ex.: `POST /api/plants`). */
  route: string;
  body: unknown;
}

type Reply = { status?: number; json?: unknown } | ((body: unknown) => unknown);

/**
 * API falsa para os testes de tela: responde a cada rota (`GET /api/plants`) com um JSON, com um erro
 * (`{ status, json }`) ou com o que a função devolver, e guarda os pedidos. Rota desconhecida falha o teste.
 */
export function fakeApi(routes: Record<string, Reply>): FakeCall[] {
  const calls: FakeCall[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn((input: string, init?: RequestInit) => {
      const route = `${init?.method ?? 'GET'} ${input}`;
      const body: unknown = typeof init?.body === 'string' ? JSON.parse(init.body) : null;
      calls.push({ route, body });
      const reply = routes[route];
      if (reply === undefined) throw new Error(`Rota sem resposta no teste: ${route}`);
      const { status = 200, json = null } =
        typeof reply === 'function' ? { json: reply(body) } : reply;
      return Promise.resolve(
        status === 204 ? new Response(null, { status }) : Response.json(json, { status }),
      );
    }),
  );
  return calls;
}

export const failure = (status: number, code: string) => ({ status, json: { code } });
export const noContent = { status: 204 };

export const visitorSession: SessionResponse = {
  accounts: 'enabled',
  emailEnabled: true,
  providers: ['google', 'github'],
  account: null,
};

export const memberSession: SessionResponse = {
  ...visitorSession,
  account: {
    id: '0d1c5a52-6a2b-4b0c-8f3e-6f1f0f3c9a10',
    email: 'ana@exemplo.org',
    displayName: 'Ana Souza',
  },
};
