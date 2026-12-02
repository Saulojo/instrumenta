import { ArrowLeft, ArrowRight, X, type LucideIcon } from 'lucide-react';
import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Icon } from '../Icon';
import { cx } from './cx';
import { Menu, type MenuEntry } from './Menu';
import { useDismiss } from './useDismiss';

export interface StripTab {
  id: string;
  label: string;
  href: string;
  icon?: LucideIcon | undefined;
  /**
   * Fixa (ex.: Processo, D49): não fecha, não se move, e as outras não passam para antes dela. As fixas ficam
   * sempre no começo.
   */
  pinned?: boolean | undefined;
}

export interface TabStripProps {
  /** Nome acessível da navegação (ex.: "Abas da planta"). */
  label: string;
  tabs: readonly StripTab[];
  activeId: string;
  onSelect: (id: string) => void;
  onClose: (id: string) => void;
  /** Mover a aba para a posição `toIndex` da lista completa (nunca antes das fixas). */
  onMove: (id: string, toIndex: number) => void;
  /** Antes das abas: ⌂ e menu da planta. */
  leading?: ReactNode | undefined;
  /** Depois das abas: o + com o menu de nova aba. */
  trailing?: ReactNode | undefined;
}

/**
 * Barra de abas como a do navegador (D49), feita de links (cada aba tem endereço próprio no fragmento da URL;
 * aria-current marca a ativa). Mover uma aba tem alternativa ao arrastar (WCAG 2.5.7): o menu da aba (botão
 * direito, Shift+F10 ou a tecla de menu) e os atalhos Alt+Shift+← e Alt+Shift+→.
 */
export function TabStrip({
  label,
  tabs,
  activeId,
  onSelect,
  onClose,
  onMove,
  leading,
  trailing,
}: TabStripProps) {
  const { t } = useTranslation();
  const [menuFor, setMenuFor] = useState<string | null>(null);
  const [dragging, setDragging] = useState<string | null>(null);
  const focusAfterRender = useRef<string | null>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const firstMovable = tabs.findIndex((tab) => !tab.pinned);

  useEffect(() => {
    const id = focusAfterRender.current;
    if (id) {
      focusAfterRender.current = null;
      listRef.current?.querySelector<HTMLElement>(`a[data-tab-id="${CSS.escape(id)}"]`)?.focus();
    }
  });

  function canMove(index: number, delta: number): boolean {
    const tab = tabs[index];
    const target = index + delta;
    return (
      !!tab && !tab.pinned && firstMovable >= 0 && target >= firstMovable && target < tabs.length
    );
  }

  function move(index: number, delta: number) {
    const tab = tabs[index];
    if (tab && canMove(index, delta)) {
      focusAfterRender.current = tab.id;
      onMove(tab.id, index + delta);
    }
  }

  function closeTab(index: number) {
    const tab = tabs[index];
    if (!tab || tab.pinned) {
      return;
    }
    // O foco vai para a aba vizinha, que continua existindo.
    const neighbor = tabs[index + 1] ?? tabs[index - 1];
    focusAfterRender.current = neighbor?.id ?? null;
    onClose(tab.id);
  }

  function onTabKeyDown(event: KeyboardEvent<HTMLAnchorElement>, index: number) {
    if (
      event.altKey &&
      event.shiftKey &&
      (event.key === 'ArrowLeft' || event.key === 'ArrowRight')
    ) {
      event.preventDefault();
      move(index, event.key === 'ArrowLeft' ? -1 : 1);
    } else if (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10')) {
      event.preventDefault();
      setMenuFor(tabs[index]?.id ?? null);
    }
  }

  return (
    <div className="ui-tabstrip">
      {leading}
      <nav aria-label={label}>
        <ul ref={listRef} className="ui-tabstrip__list">
          {tabs.map((tab, index) => {
            const active = tab.id === activeId;
            return (
              <li
                key={tab.id}
                className={cx(
                  'ui-tabstrip__tab',
                  active && 'ui-tabstrip__tab--active',
                  dragging === tab.id && 'ui-tabstrip__tab--dragging',
                )}
                data-tab={tab.id}
                draggable={!tab.pinned}
                onDragStart={(event) => {
                  event.dataTransfer.setData('text/plain', tab.id);
                  event.dataTransfer.effectAllowed = 'move';
                  setDragging(tab.id);
                }}
                onDragEnd={() => setDragging(null)}
                onDragOver={(event) => {
                  if (dragging && !tab.pinned) {
                    event.preventDefault();
                  }
                }}
                onDrop={(event) => {
                  event.preventDefault();
                  const id = event.dataTransfer.getData('text/plain') || dragging;
                  setDragging(null);
                  if (id && id !== tab.id && !tab.pinned) {
                    onMove(id, index);
                  }
                }}
              >
                <TabMenuAnchor open={menuFor === tab.id} onDismiss={() => setMenuFor(null)}>
                  <a
                    href={tab.href}
                    className="ui-tabstrip__link"
                    aria-current={active ? 'page' : undefined}
                    data-tab-id={tab.id}
                    data-testid={`tab-${tab.id}`}
                    onClick={(event) => {
                      if (
                        !event.ctrlKey &&
                        !event.metaKey &&
                        !event.shiftKey &&
                        event.button === 0
                      ) {
                        event.preventDefault();
                        onSelect(tab.id);
                      }
                    }}
                    onKeyDown={(event) => onTabKeyDown(event, index)}
                    onContextMenu={(event) => {
                      if (!tab.pinned) {
                        event.preventDefault();
                        setMenuFor(tab.id);
                      }
                    }}
                  >
                    {tab.icon && <Icon icon={tab.icon} size={16} />}
                    {tab.label}
                  </a>
                  {menuFor === tab.id && !tab.pinned && (
                    <div className="ui-popover">
                      <Menu
                        label={t('plantBar.tabOptions', { name: tab.label })}
                        items={tabMenuItems(index)}
                        onClose={() => {
                          setMenuFor(null);
                          if (!focusAfterRender.current) {
                            focusAfterRender.current = tab.id;
                          }
                        }}
                      />
                    </div>
                  )}
                </TabMenuAnchor>
                {!tab.pinned && (
                  <button
                    type="button"
                    className="ui-tabstrip__icon-button"
                    aria-label={t('plantBar.closeTab', { name: tab.label })}
                    title={t('plantBar.closeTab', { name: tab.label })}
                    data-testid={`close-tab-${tab.id}`}
                    onClick={() => closeTab(index)}
                  >
                    <Icon icon={X} size={16} />
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      </nav>
      {trailing}
    </div>
  );

  function tabMenuItems(index: number): MenuEntry[] {
    const tab = tabs[index];
    return [
      {
        id: 'left',
        label: t('plantBar.moveTabLeft'),
        icon: ArrowLeft,
        hint: 'Alt+Shift+←',
        disabled: !canMove(index, -1),
        onSelect: () => move(index, -1),
      },
      {
        id: 'right',
        label: t('plantBar.moveTabRight'),
        icon: ArrowRight,
        hint: 'Alt+Shift+→',
        disabled: !canMove(index, 1),
        onSelect: () => move(index, 1),
      },
      'separator',
      {
        id: 'close',
        label: t('plantBar.closeTab', { name: tab?.label ?? '' }),
        icon: X,
        onSelect: () => closeTab(index),
      },
    ];
  }
}

function TabMenuAnchor({
  open,
  onDismiss,
  children,
}: {
  open: boolean;
  onDismiss: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  useDismiss(ref, open, onDismiss);
  return (
    <span ref={ref} className="ui-popover-anchor">
      {children}
    </span>
  );
}

/** Ajuda para quem guarda a ordem das abas: move `id` para `toIndex`, mantendo as fixas no começo. */
export function moveTab<T extends { id: string; pinned?: boolean | undefined }>(
  tabs: readonly T[],
  id: string,
  toIndex: number,
): T[] {
  const from = tabs.findIndex((tab) => tab.id === id);
  const tab = tabs[from];
  if (!tab || tab.pinned) {
    return [...tabs];
  }
  const firstMovable = tabs.findIndex((item) => !item.pinned);
  const target = Math.min(Math.max(toIndex, firstMovable), tabs.length - 1);
  const next = tabs.filter((item) => item.id !== id);
  next.splice(target, 0, tab);
  return next;
}
