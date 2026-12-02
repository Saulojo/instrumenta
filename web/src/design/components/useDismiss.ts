import { useEffect, type RefObject } from 'react';

/**
 * Fecha um elemento flutuante (menu, popover) quando a pessoa clica ou toca fora dele. O Esc é tratado por
 * quem tem o foco (o menu ou o popover), para devolver o foco ao botão que abriu.
 */
export function useDismiss(
  ref: RefObject<HTMLElement | null>,
  active: boolean,
  onDismiss: () => void,
): void {
  useEffect(() => {
    if (!active) {
      return;
    }
    function onPointerDown(event: PointerEvent) {
      if (ref.current && event.target instanceof Node && !ref.current.contains(event.target)) {
        onDismiss();
      }
    }
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [ref, active, onDismiss]);
}
