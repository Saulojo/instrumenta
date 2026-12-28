import { useEffect, useRef, useState, type RefObject } from 'react';

/** Verdadeiro se a pessoa pediu "reduzir movimento" no sistema (WCAG 2.3.3). */
export function prefersReducedMotion(): boolean {
  return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
}

/**
 * Diz quando um elemento aparece na tela pela primeira vez, para a entrada suave. Sem IntersectionObserver, já
 * começa à vista: o conteúdo nunca depende da animação.
 */
export function useSeen<T extends Element>(onSeen?: () => void): [RefObject<T | null>, boolean] {
  const ref = useRef<T>(null);
  const [seen, setSeen] = useState(() => typeof IntersectionObserver === 'undefined');
  const callback = useRef(onSeen);
  useEffect(() => {
    callback.current = onSeen;
  });

  useEffect(() => {
    const element = ref.current;
    if (seen || !element) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;
        observer.disconnect();
        setSeen(true);
        callback.current?.();
      },
      { threshold: 0.2 },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, [seen]);

  return [ref, seen];
}
