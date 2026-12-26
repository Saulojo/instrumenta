import type { ApiError } from './contracts.generated';

/** Erro da API REST: só o código (D35), traduzido pela interface. */
export class ApiRequestError extends Error {
  constructor(
    readonly code: string,
    readonly status: number,
  ) {
    super(`API respondeu HTTP ${status} (${code})`);
  }
}

/** Código do erro de uma chamada à API; `network` se o servidor não respondeu. */
export function errorCode(error: unknown): string {
  return error instanceof ApiRequestError ? error.code : 'network';
}

export interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'DELETE';
  /** Corpo, mandado em JSON. */
  body?: object;
  signal?: AbortSignal | undefined;
}

/** Chama a API; lança `ApiRequestError` se ela responder com erro. */
export async function request(path: string, options: RequestOptions = {}): Promise<Response> {
  const response = await fetch(path, {
    method: options.method ?? 'GET',
    signal: options.signal ?? null,
    ...(options.body && {
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(options.body),
    }),
  });
  if (response.ok) return response;
  let code = 'unknown';
  try {
    code = ((await response.json()) as ApiError).code ?? code;
  } catch {
    // corpo vazio ou não JSON
  }
  throw new ApiRequestError(code, response.status);
}

export async function requestJson<T>(path: string, options?: RequestOptions): Promise<T> {
  return (await (await request(path, options)).json()) as T;
}
