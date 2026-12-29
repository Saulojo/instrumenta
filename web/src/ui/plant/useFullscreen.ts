import { useSyncExternalStore } from 'react';

function subscribe(listener: () => void): () => void {
  document.addEventListener('fullscreenchange', listener);
  return () => document.removeEventListener('fullscreenchange', listener);
}

function setFullscreen(enabled: boolean): void {
  // A página inteira, e não só a cena: diálogos, avisos e alarmes continuam aparecendo.
  const change = enabled
    ? document.documentElement.requestFullscreen({ navigationUI: 'hide' })
    : document.exitFullscreen();
  // Recusada pelo navegador (ex.: num iframe sem permissão), a página fica como está.
  change.catch(() => undefined);
}

/** Tela cheia da página; muda também quando a pessoa sai com Esc ou F11. */
export function useFullscreen(): [boolean, (enabled: boolean) => void] {
  const enabled = useSyncExternalStore(subscribe, () => Boolean(document.fullscreenElement));
  return [enabled, setFullscreen];
}
