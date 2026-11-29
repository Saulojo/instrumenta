import { useEffect, useState } from 'react';

/** Relógio da página (ms), que anda a cada `periodMs` (prazo do pareamento, escritas recentes). */
export function useNow(periodMs = 1000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), periodMs);
    return () => clearInterval(timer);
  }, [periodMs]);
  return now;
}
