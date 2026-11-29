import type { SignalInfo, StateMessage, WelcomeMessage } from '../../net/contracts.generated';
import { engineeringValue, formatNumber } from '../format';

export interface SignalReading {
  info: SignalInfo;
  /** Valor em SI, como o servidor manda. */
  si: number;
  /** Valor na unidade de tela (SI × fator, D29). */
  engineering: number;
  /** Número formatado no idioma, sem a unidade. */
  text: string;
}

/** Valor atual de uma saída da planta, pelo nome; nulo se o cenário não a tem. */
export function readSignal(
  welcome: WelcomeMessage,
  state: StateMessage,
  name: string,
  language: string,
): SignalReading | null {
  const index = welcome.outputs.findIndex((o) => o.name === name);
  const info = welcome.outputs[index];
  if (!info) return null;
  const si = state.outputs[index] ?? 0;
  const engineering = engineeringValue(si, info);
  return { info, si, engineering, text: formatNumber(language, engineering) };
}

/** Tipo de transmissor pela primeira letra da tag (ISA-5.1): L nível, P pressão, F vazão. */
export function transmitterKind(tag: string): 'level' | 'pressure' | 'flow' | null {
  switch (tag[0]) {
    case 'L':
      return 'level';
    case 'P':
      return 'pressure';
    case 'F':
      return 'flow';
    default:
      return null;
  }
}

/** Transmissores do cenário (saídas analógicas com faixa e tag terminada em T, ex.: LT-101). */
export function transmitters(welcome: WelcomeMessage): SignalInfo[] {
  return welcome.outputs.filter(
    (o) => o.kind === 'analog' && o.lrv !== null && o.urv !== null && /^[A-Z]+T-\d+$/.test(o.name),
  );
}
