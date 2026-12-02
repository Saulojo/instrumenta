import { Activity, Box, List, Plug, Settings, Table, type LucideIcon } from 'lucide-react';

/**
 * Abas da planta (D49): Processo fica fixa; as ferramentas abrem pelo + (T23) em abas que se fecham e se
 * reordenam. A aba ativa fica no fragmento da URL (`#monitor`), e as abertas ficam lembradas por planta, só
 * neste navegador. O Configurador HART e o Programa Ladder entram nas Etapas 17 e 22.
 */
export const plantTabIds = [
  'process',
  'trends',
  'connection',
  'settings',
  'monitor',
  'log',
] as const;
export type PlantTabId = (typeof plantTabIds)[number];

/** Ferramentas que o menu de nova aba abre em aba (a Processo é fixa e não está nele). */
export const toolTabIds = ['trends', 'connection', 'settings', 'monitor', 'log'] as const;
export type ToolTabId = (typeof toolTabIds)[number];

export const tabIcons: Record<PlantTabId, LucideIcon> = {
  process: Box,
  trends: Activity,
  connection: Plug,
  settings: Settings,
  monitor: Table,
  log: List,
};

/** Fragmentos antigos (Etapas 7 e 8) que ainda abrem a aba certa. */
const legacyHashes: Record<string, PlantTabId> = { communication: 'settings' };

export function isPlantTab(value: string): value is PlantTabId {
  return (plantTabIds as readonly string[]).includes(value);
}

/** Aba pedida no fragmento da URL (`#log`); Processo quando o fragmento está vazio ou não é aba. */
export function tabFromHash(hash: string): PlantTabId {
  const name = hash.replace(/^#/, '');
  if (isPlantTab(name)) return name;
  return legacyHashes[name] ?? 'process';
}

export function tabsStorageKey(plantId: string): string {
  return `industrialsim:tabs:${plantId}`;
}

/**
 * Abas abertas, na ordem: sempre começa pela Processo, sem repetir e só com abas que existem. Serve para o que
 * vem do armazenamento do navegador, que pode ser de outra versão do site.
 */
export function normalizeTabs(value: unknown): PlantTabId[] {
  const list = Array.isArray(value) ? value : [];
  const tabs = list.filter(
    (item, index): item is PlantTabId =>
      typeof item === 'string' &&
      isPlantTab(item) &&
      item !== 'process' &&
      list.indexOf(item) === index,
  );
  return ['process', ...tabs];
}

export function loadTabs(plantId: string, storage: Storage = window.localStorage): PlantTabId[] {
  try {
    const raw = storage.getItem(tabsStorageKey(plantId));
    return normalizeTabs(raw === null ? [] : JSON.parse(raw));
  } catch {
    return normalizeTabs([]);
  }
}

export function saveTabs(
  plantId: string,
  tabs: readonly PlantTabId[],
  storage: Storage = window.localStorage,
): void {
  try {
    storage.setItem(tabsStorageKey(plantId), JSON.stringify(tabs.filter((t) => t !== 'process')));
  } catch {
    // Sem armazenamento (modo privado cheio, bloqueado): as abas só não ficam lembradas.
  }
}

/** Abre a aba no fim, se ainda não estiver aberta. */
export function withTab(tabs: readonly PlantTabId[], id: PlantTabId): PlantTabId[] {
  return tabs.includes(id) ? [...tabs] : [...tabs, id];
}

/** Fecha a aba (a Processo não fecha). */
export function withoutTab(tabs: readonly PlantTabId[], id: PlantTabId): PlantTabId[] {
  return id === 'process' ? [...tabs] : tabs.filter((t) => t !== id);
}

/** Aba que fica ativa quando a ativa fecha: a da direita ou, na última, a da esquerda. */
export function neighborTab(tabs: readonly PlantTabId[], closed: PlantTabId): PlantTabId {
  const index = tabs.indexOf(closed);
  return tabs[index + 1] ?? tabs[index - 1] ?? 'process';
}
