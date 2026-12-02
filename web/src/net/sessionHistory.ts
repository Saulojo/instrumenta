/** Um ponto do histórico: tempo simulado (s) e as entradas e saídas da planta em SI, na ordem do `welcome`. */
export interface TrendPoint {
  time: number;
  inputs: readonly number[];
  outputs: readonly number[];
}

export interface SessionHistoryOptions {
  /** Janela recente, com todos os pontos (padrão: 120 s, como no servidor). */
  recentSeconds?: number | undefined;
  /** Intervalo dos pontos mais antigos (padrão: 1 s). */
  coarsePeriodSeconds?: number | undefined;
  /** Pontos reduzidos guardados no máximo (padrão: 12 h a 1 Hz). */
  maxCoarsePoints?: number | undefined;
}

/**
 * Histórico da sessão na IHM (D47), com a mesma regra do servidor (`PlantHistory`): os últimos 2 minutos com
 * todos os estados e o resto a 1 ponto por segundo. Começa com o `history` que o servidor manda ao conectar e
 * cresce com cada `state`. Guarda só o que o servidor mandou (D01).
 */
export class SessionHistory {
  /** Pontos, do mais antigo ao mais novo; os `coarseCount` primeiros já foram reduzidos. */
  readonly points: TrendPoint[] = [];
  private coarseCount = 0;
  private lastCoarseTime = Number.NEGATIVE_INFINITY;
  private readonly recentSeconds: number;
  private readonly coarsePeriodSeconds: number;
  private readonly maxCoarsePoints: number;

  constructor(options: SessionHistoryOptions = {}) {
    this.recentSeconds = options.recentSeconds ?? 120;
    this.coarsePeriodSeconds = options.coarsePeriodSeconds ?? 1;
    this.maxCoarsePoints = options.maxCoarsePoints ?? 12 * 3600;
  }

  get lastTime(): number {
    return this.points.at(-1)?.time ?? Number.NEGATIVE_INFINITY;
  }

  clear(): void {
    this.points.length = 0;
    this.coarseCount = 0;
    this.lastCoarseTime = Number.NEGATIVE_INFINITY;
  }

  /** Troca tudo pelo histórico do servidor (já reduzido por ele). */
  replace(points: readonly TrendPoint[]): void {
    this.clear();
    for (const point of points) this.add(point);
  }

  /** Acrescenta um ponto; pontos fora de ordem são ignorados (a planta só volta no tempo ao reiniciar). */
  add(point: TrendPoint): boolean {
    if (point.time <= this.lastTime) return false;
    this.points.push(point);

    const start = point.time - this.recentSeconds;
    for (;;) {
      const oldest = this.points[this.coarseCount];
      if (oldest === undefined || oldest.time >= start) break;
      if (oldest.time >= this.lastCoarseTime + this.coarsePeriodSeconds - 1e-9) {
        this.lastCoarseTime = oldest.time;
        this.coarseCount++;
        if (this.coarseCount > this.maxCoarsePoints) {
          this.points.shift();
          this.coarseCount--;
        }
      } else {
        this.points.splice(this.coarseCount, 1);
      }
    }
    return true;
  }
}

/** Primeiro índice com tempo maior ou igual a `time` (busca binária; os pontos estão em ordem). */
export function firstIndexAtOrAfter(points: readonly TrendPoint[], time: number): number {
  let low = 0;
  let high = points.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if ((points[middle]?.time ?? 0) < time) low = middle + 1;
    else high = middle;
  }
  return low;
}
