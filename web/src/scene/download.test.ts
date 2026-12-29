import { afterEach, describe, expect, it, vi } from 'vitest';
import { downloadModel, loadModel } from './download';

afterEach(() => vi.unstubAllGlobals());

function reply(chunks: number[][], status = 200) {
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(new Uint8Array(chunk));
      controller.close();
    },
  });
  vi.stubGlobal('fetch', () => Promise.resolve(new Response(body, { status })));
}

describe('downloadModel', () => {
  it('junta os pedaços e informa o progresso', async () => {
    reply([[1, 2], [3], [4]]);
    const progress: number[] = [];
    const data = await downloadModel(
      '/m.glb',
      4,
      (f) => progress.push(f),
      new AbortController().signal,
    );
    expect([...data]).toEqual([1, 2, 3, 4]);
    expect(progress).toEqual([0.5, 0.75, 1]);
  });

  it('falha com o código HTTP', async () => {
    reply([], 404);
    await expect(
      downloadModel('/m.glb', 4, () => undefined, new AbortController().signal),
    ).rejects.toThrow('404');
  });
});

describe('loadModel', () => {
  function fakeCache() {
    const entries = new Map<string, Response>();
    vi.stubGlobal('caches', {
      open: () =>
        Promise.resolve({
          match: (url: string) => Promise.resolve(entries.get(url)?.clone()),
          keys: () => Promise.resolve([...entries.keys()]),
          delete: (url: string) => Promise.resolve(entries.delete(url)),
          put: (url: string, response: Response) => {
            entries.set(url, response);
            return Promise.resolve();
          },
        }),
    });
    return entries;
  }
  const load = (url: string, bytes: number) =>
    loadModel(url, bytes, () => undefined, new AbortController().signal);

  it('baixa uma vez e depois usa o guardado, trocando-o quando o modelo muda', async () => {
    const entries = fakeCache();
    reply([[1, 2]]);
    await load('/a.glb', 2);
    await vi.waitFor(() => expect([...entries.keys()]).toEqual(['/a.glb']));
    vi.stubGlobal('fetch', () => Promise.reject(new Error('não devia baixar')));
    expect([...(await load('/a.glb', 2))]).toEqual([1, 2]);
    reply([[3]]);
    expect([...(await load('/b.glb', 1))]).toEqual([3]);
    await vi.waitFor(() => expect([...entries.keys()]).toEqual(['/b.glb']));
  });

  it('sem Cache Storage, ou com o guardado incompleto, baixa do servidor', async () => {
    reply([[5]]);
    expect([...(await load('/a.glb', 1))]).toEqual([5]);
    fakeCache().set('/a.glb', new Response(new Uint8Array([9])));
    reply([[6, 7]]);
    expect([...(await load('/a.glb', 2))]).toEqual([6, 7]);
  });
});
