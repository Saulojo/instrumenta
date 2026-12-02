import {
  ModbusAreas,
  MonitorPointKinds,
  type MonitorPointInfo,
} from '../../net/contracts.generated';

/** Notação dos endereços no monitor, escolhida por usuário (descritivo: "Notação de endereços exibida"). */
export type AddressNotation = 'base0' | 'classic';

const NOTATION_KEY = 'industrialsim.addressNotation';
export const NOTATIONS: readonly AddressNotation[] = ['base0', 'classic'];

/** Notação guardada no navegador; base 0 se não houver (ou se o armazenamento estiver bloqueado). */
export function loadNotation(): AddressNotation {
  try {
    return window.localStorage.getItem(NOTATION_KEY) === 'classic' ? 'classic' : 'base0';
  } catch {
    return 'base0';
  }
}

export function saveNotation(notation: AddressNotation): void {
  try {
    window.localStorage.setItem(NOTATION_KEY, notation);
  } catch {
    // Sem armazenamento: a escolha vale só nesta página.
  }
}

/** Valor bruto de uma linha, como o mestre o vê: bit, `INT`, `UINT` ou as duas palavras do `float32`. */
export function rawText(point: MonitorPointInfo, words: readonly number[]): string {
  if (point.kind === MonitorPointKinds.digital || point.kind === MonitorPointKinds.watchdogStatus) {
    return String(words[0] ?? 0);
  }
  if (point.length === 2) {
    return words.map((w) => `0x${w.toString(16).toUpperCase().padStart(4, '0')}`).join(' ');
  }
  const word = words[0] ?? 0;
  return String(
    point.kind === MonitorPointKinds.heartbeat || word < 0x8000 ? word : word - 0x10000,
  );
}

/** Se o mestre lê este ponto e a IHM pode forçá-lo (entradas discretas e medições analógicas). */
export function isForceable(point: MonitorPointInfo): boolean {
  return (
    (point.area === ModbusAreas.discreteInput &&
      (point.kind === MonitorPointKinds.digital ||
        point.kind === MonitorPointKinds.watchdogStatus)) ||
    (point.area === ModbusAreas.inputRegister && point.kind === MonitorPointKinds.analog)
  );
}
