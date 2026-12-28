import { useCallback, useEffect, useState } from 'react';
import { errorCode } from '../../net/request';

/** Intervalo para atualizar as páginas de turma: alunos entram e plantas abrem sem esta página saber. */
export const refreshMs = 10_000;

export interface Polled<T> {
  data: T | null;
  /** Código do erro da última consulta. */
  error: string | null;
  reload: () => Promise<void>;
}

/** Consulta a API ao abrir e de tempos em tempos. `fetcher` precisa ser estável (useCallback). */
export function usePolled<T>(fetcher: (signal?: AbortSignal) => Promise<T>): Polled<T> {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(
    async (signal?: AbortSignal) => {
      try {
        const next = await fetcher(signal);
        if (signal?.aborted) return;
        setData(next);
        setError(null);
      } catch (reason) {
        if (!signal?.aborted) setError(errorCode(reason));
      }
    },
    [fetcher],
  );

  useEffect(() => {
    const controller = new AbortController();
    const refresh = () => void load(controller.signal);
    // Fora do corpo do efeito: a primeira consulta também só muda o estado quando a resposta chega.
    const first = setTimeout(refresh, 0);
    const timer = setInterval(refresh, refreshMs);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
      controller.abort();
    };
  }, [load]);

  return { data, error, reload: load };
}
