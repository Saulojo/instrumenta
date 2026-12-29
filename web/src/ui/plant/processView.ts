import { useEffect, useState } from 'react';
import { supports3d } from '../../scene/support';

/** Vista da aba Processo (D103): sinóptico 2D ou cena 3D. */
export type ProcessView = '2d' | '3d';

export const processViews: readonly ProcessView[] = ['2d', '3d'];
export const processViewStorageKey = 'instrumenta:process-view';
/** Vista de quem ainda não escolheu. Passa a '3d' na Etapa 14F. */
export const defaultProcessView: ProcessView = '2d';

function load(): ProcessView {
  try {
    const stored = window.localStorage.getItem(processViewStorageKey);
    return processViews.find((view) => view === stored) ?? defaultProcessView;
  } catch {
    return defaultProcessView;
  }
}

/** Vista escolhida, guardada neste navegador; Alt+2 e Alt+3 trocam. */
export function useProcessView(): {
  view: ProcessView;
  supported: boolean;
  setView: (view: ProcessView) => void;
} {
  const [view, setViewState] = useState(load);
  const [supported] = useState(supports3d);

  function setView(next: ProcessView) {
    setViewState(next);
    try {
      window.localStorage.setItem(processViewStorageKey, next);
    } catch {
      // Sem localStorage, a escolha vale só nesta página.
    }
  }

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (!event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      if (event.code !== 'Digit2' && event.code !== 'Digit3') return;
      event.preventDefault();
      setView(event.code === 'Digit2' ? '2d' : '3d');
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  return { view, supported, setView };
}
