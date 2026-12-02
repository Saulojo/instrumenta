import { useEffect, useState } from 'react';
import { moveTab } from '../../design/components';
import {
  loadTabs,
  neighborTab,
  saveTabs,
  tabFromHash,
  withoutTab,
  withTab,
  type PlantTabId,
} from './tabs';

export interface PlantTabs {
  /** Abas abertas, na ordem da barra (a Processo primeiro). */
  tabs: readonly PlantTabId[];
  active: PlantTabId;
  /** Vai para a aba (e a abre, se estiver fechada). Cria uma entrada no histórico: o Voltar do navegador volta. */
  select: (id: PlantTabId) => void;
  close: (id: PlantTabId) => void;
  move: (id: PlantTabId, toIndex: number) => void;
}

interface TabsState {
  tabs: PlantTabId[];
  active: PlantTabId;
}

function initial(plantId: string): TabsState {
  const active = tabFromHash(window.location.hash);
  return { tabs: withTab(loadTabs(plantId), active), active };
}

/** Abas de uma planta (D49): ativa no fragmento da URL, abertas lembradas no navegador. */
export function usePlantTabs(plantId: string): PlantTabs {
  const [state, setState] = useState(() => initial(plantId));

  useEffect(() => {
    // Fragmento antigo (ex.: #communication) ou que não é aba: a URL passa a dizer a aba mostrada.
    const { hash } = window.location;
    const shown = `#${tabFromHash(hash)}`;
    if (hash && hash !== shown) {
      window.history.replaceState(window.history.state, '', shown);
    }
  }, []);

  useEffect(() => {
    function onLocation() {
      const active = tabFromHash(window.location.hash);
      setState((s) => ({ tabs: withTab(s.tabs, active), active }));
    }
    window.addEventListener('popstate', onLocation);
    window.addEventListener('hashchange', onLocation);
    return () => {
      window.removeEventListener('popstate', onLocation);
      window.removeEventListener('hashchange', onLocation);
    };
  }, []);

  useEffect(() => saveTabs(plantId, state.tabs), [plantId, state.tabs]);

  function select(id: PlantTabId) {
    const s = state;
    if (s.active !== id) {
      window.history.pushState(window.history.state, '', `#${id}`);
    }
    setState({ tabs: withTab(s.tabs, id), active: id });
  }

  function close(id: PlantTabId) {
    const s = state;
    if (id === 'process' || !s.tabs.includes(id)) return;
    const active = s.active === id ? neighborTab(s.tabs, id) : s.active;
    if (active !== s.active) {
      window.history.replaceState(window.history.state, '', `#${active}`);
    }
    setState({ tabs: withoutTab(s.tabs, id), active });
  }

  function move(id: PlantTabId, toIndex: number) {
    const s = state;
    const moved = moveTab(
      s.tabs.map((tab) => ({ id: tab, pinned: tab === 'process' })),
      id,
      toIndex,
    );
    setState({ ...s, tabs: moved.map((tab) => tab.id) });
  }

  return { tabs: state.tabs, active: state.active, select, close, move };
}
