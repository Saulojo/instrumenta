import { useSyncExternalStore } from 'react';

/**
 * Navegação mínima pelo caminho da URL (sem biblioteca de rotas); as rotas estão em App.tsx. `/plants/{id}` mostra a planta e `/plants/{id}/io-map` é o mapa de I/O para imprimir ou salvar em PDF.
 * O servidor devolve a página para qualquer caminho fora de `/api`.
 */
const navigationEvent = 'instrumenta:navigate';

function subscribe(listener: () => void): () => void {
  window.addEventListener('popstate', listener);
  window.addEventListener(navigationEvent, listener);
  return () => {
    window.removeEventListener('popstate', listener);
    window.removeEventListener(navigationEvent, listener);
  };
}

export function usePath(): string {
  return useSyncExternalStore(subscribe, () => window.location.pathname);
}

/**
 * Troca a página e volta ao topo, como o navegador faz ao abrir outra; com uma seção (`#…`), quem rola é a própria
 * página. `replace` não deixa a atual no histórico (redirecionamentos).
 */
export function navigate(path: string, options: { replace?: boolean } = {}): void {
  if (options.replace) window.history.replaceState(null, '', path);
  else window.history.pushState(null, '', path);
  window.dispatchEvent(new Event(navigationEvent));
  if (!path.includes('#')) window.scrollTo(0, 0);
}

export function plantPath(plantId: string): string {
  return `/plants/${encodeURIComponent(plantId)}`;
}

/** Identificador da planta num caminho `/plants/{id}`; nulo nos outros caminhos. */
export function plantIdFromPath(path: string): string | null {
  const match = /^\/plants\/([^/]+)\/?$/.exec(path);
  return match?.[1] ? decodeURIComponent(match[1]) : null;
}

/** Página de impressão do mapa de I/O de uma planta. */
export function ioMapPath(plantId: string): string {
  return `${plantPath(plantId)}/io-map`;
}

/** Identificador da planta num caminho `/plants/{id}/io-map`; nulo nos outros caminhos. */
export function ioMapPlantIdFromPath(path: string): string | null {
  const match = /^\/plants\/([^/]+)\/io-map\/?$/.exec(path);
  return match?.[1] ? decodeURIComponent(match[1]) : null;
}

/** Turma num caminho `/classes/{id}` e a atividade em `/classes/{id}/activities/{id}/live`; nulo nos outros. */
export function classRouteFromPath(
  path: string,
): { classId: string; activityId: string | null } | null {
  const match = /^\/classes\/([^/]+)(?:\/activities\/([^/]+)\/live)?\/?$/.exec(path);
  return match?.[1]
    ? {
        classId: decodeURIComponent(match[1]),
        activityId: match[2] ? decodeURIComponent(match[2]) : null,
      }
    : null;
}
