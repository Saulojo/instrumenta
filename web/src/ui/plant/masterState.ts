import { useEffect, useState } from 'react';
import type { ModbusStatusMessage } from '../../net/contracts.generated';

/**
 * Estado do mestre Modbus na barra de estado (D49): nenhum, aguardando pareamento, conectado ou com erro
 * (respondendo com exceções Modbus há pouco). É o estado mais importante da barra, porque a planta não tem
 * controle próprio.
 */
export type MasterState = 'none' | 'pending' | 'connected' | 'error';

export interface MasterInfo {
  state: MasterState;
  /** IP do mestre conectado ou do pedido pendente. */
  address: string | null;
}

export function masterInfo(
  modbus: ModbusStatusMessage | null,
  recentExceptions: boolean,
): MasterInfo {
  const connected = modbus?.connections.find((c) => c.authorized);
  if (connected) {
    return { state: recentExceptions ? 'error' : 'connected', address: connected.address };
  }
  const pending = modbus?.pendingRequests[0];
  if (pending) return { state: 'pending', address: pending.address };
  return { state: 'none', address: null };
}

/** Por quanto tempo uma exceção Modbus deixa o mestre "com erro" na barra. */
export const exceptionWindowMs = 10_000;

/**
 * Se o servidor respondeu com exceção Modbus nos últimos `windowMs`: compara o contador de exceções que o
 * servidor manda com o anterior (não calcula nada da planta).
 */
export function useRecentExceptions(
  count: number | undefined,
  windowMs = exceptionWindowMs,
): boolean {
  const [last, setLast] = useState(count);
  const [recent, setRecent] = useState(false);
  if (count !== last) {
    if (last !== undefined && count !== undefined && count > last) setRecent(true);
    setLast(count);
  }
  useEffect(() => {
    if (!recent) return;
    const timer = setTimeout(() => setRecent(false), windowMs);
    return () => clearTimeout(timer);
  }, [recent, last, windowMs]);
  return recent;
}

/** Verdadeiro só depois de `value` ficar verdadeiro por `delayMs` (para avisos não piscarem em quedas curtas). */
export function useDelayed(value: boolean, delayMs: number): boolean {
  const [shown, setShown] = useState(false);
  if (!value && shown) setShown(false);
  useEffect(() => {
    if (!value) return;
    const timer = setTimeout(() => setShown(true), delayMs);
    return () => clearTimeout(timer);
  }, [value, delayMs]);
  return value && shown;
}
