import { useSyncExternalStore } from 'react';
import { fetchSession } from './account';
import { AccountsStatuses, type SessionResponse } from './contracts.generated';

/**
 * Quem está usando o site, para toda a interface: nulo até a primeira resposta. `refreshSession` consulta de novo
 * depois de entrar, sair ou mudar a conta.
 */
let current: SessionResponse | null = null;
let latest = 0;
const listeners = new Set<() => void>();

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function setSession(session: SessionResponse | null): void {
  latest++;
  current = session;
  listeners.forEach((listener) => listener());
}

/** Consulta a sessão. Sem resposta do servidor, fica como contas indisponíveis. */
export async function refreshSession(): Promise<void> {
  const call = ++latest;
  let session: SessionResponse;
  try {
    session = await fetchSession();
  } catch {
    session = {
      accounts: AccountsStatuses.unavailable,
      emailEnabled: false,
      providers: [],
      account: null,
    };
  }
  // Uma consulta mais nova (ou o teste) já respondeu: esta ficou velha.
  if (call === latest) setSession(session);
}

export function useSession(): SessionResponse | null {
  return useSyncExternalStore(subscribe, () => current);
}
