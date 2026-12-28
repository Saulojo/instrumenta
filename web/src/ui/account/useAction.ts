import { useState } from 'react';
import { errorCode } from '../../net/request';

export interface Action {
  busy: boolean;
  /** Código do erro da última tentativa. */
  error: string | null;
  /** Executa e devolve se deu certo; o erro fica em `error`. */
  run: (action: () => Promise<void>) => Promise<boolean>;
  clear: () => void;
}

/** Uma chamada à API disparada por um botão: ocupado enquanto roda e o código do erro se falhar. */
export function useAction(initialError: string | null = null): Action {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(initialError);
  return {
    busy,
    error,
    clear: () => setError(null),
    run: async (action) => {
      setBusy(true);
      setError(null);
      try {
        await action();
        return true;
      } catch (reason) {
        setError(errorCode(reason));
        return false;
      } finally {
        setBusy(false);
      }
    },
  };
}
