import { afterEach, describe, expect, it, vi } from 'vitest';
import { downloadModel } from './download';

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
