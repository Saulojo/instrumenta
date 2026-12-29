const cacheName = 'instrumenta-models';

/**
 * Modelos guardados no navegador, fora do cache comum, que recusa arquivos de dezenas de MB. O endereço tem o hash do
 * conteúdo: o que está guardado nunca fica velho, e um modelo novo toma o lugar do anterior. Sem o Cache Storage (página
 * sem HTTPS, armazenamento bloqueado), a cena abre do mesmo jeito, baixando sempre.
 */
async function openCache(): Promise<Cache | null> {
  try {
    return await caches.open(cacheName);
  } catch {
    return null;
  }
}

async function keep(cache: Cache, url: string, data: Uint8Array<ArrayBuffer>): Promise<void> {
  try {
    for (const old of await cache.keys()) await cache.delete(old);
    await cache.put(url, new Response(data));
  } catch {
    // Sem espaço: fica para a próxima.
  }
}

/** Modelo da cena: o guardado no navegador ou, na falta dele, o do servidor. */
export async function loadModel(
  url: string,
  totalBytes: number,
  onProgress: (fraction: number) => void,
  signal: AbortSignal,
): Promise<Uint8Array<ArrayBuffer>> {
  const cache = await openCache();
  const stored = await cache?.match(url);
  if (stored) {
    const data = new Uint8Array(await stored.arrayBuffer());
    if (data.length === totalBytes) {
      onProgress(1);
      return data;
    }
  }
  const data = await downloadModel(url, totalBytes, onProgress, signal);
  if (cache) void keep(cache, url, data.slice());
  return data;
}

/**
 * Baixa o modelo da cena informando o progresso (0 a 1). O tamanho vem do servidor junto com o endereço, porque o
 * Content-Length some quando um proxy comprime a resposta.
 */
export async function downloadModel(
  url: string,
  totalBytes: number,
  onProgress: (fraction: number) => void,
  signal: AbortSignal,
): Promise<Uint8Array<ArrayBuffer>> {
  const response = await fetch(url, { signal });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  if (!response.body) return new Uint8Array(await response.arrayBuffer());

  const chunks: Uint8Array[] = [];
  let received = 0;
  const reader = response.body.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    received += value.length;
    onProgress(Math.min(1, received / totalBytes));
  }

  const data = new Uint8Array(received);
  let offset = 0;
  for (const chunk of chunks) {
    data.set(chunk, offset);
    offset += chunk.length;
  }
  return data;
}
