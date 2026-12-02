import { cx } from '../components/cx';

/** Ponto de uma série: [tempo simulado em s, valor em % da faixa (0 a 100)]. */
export type TrendPoint = readonly [number, number];

export interface TrendSeries {
  /** Sinal (vai em data-signal na linha, para os testes de ponta a ponta). */
  id: string;
  label: string;
  points: readonly TrendPoint[];
  /** Valor atual formatado, mostrado na legenda (ex.: "0,512 m"). */
  valueText?: string | undefined;
}

export interface TrendProps {
  /** Até 5 séries: cada posição tem cor e traço próprios (trend-1 a trend-5; ISA-101 I4). */
  series: readonly TrendSeries[];
  /** Janela de tempo mostrada, em segundos, terminando em `now`. */
  windowSeconds: number;
  /** Fim da janela (tempo simulado mais recente); o padrão é o último ponto. */
  now?: number | undefined;
  /** Nome acessível do gráfico. */
  label: string;
  /** Altura em px. */
  height?: number | undefined;
  /** Texto quando ainda não há pontos. */
  emptyText?: string | undefined;
  /** Atributos do valor na legenda (ex.: data-testid e data-value, para os testes de ponta a ponta). */
  valueProps?: ((series: TrendSeries) => Record<string, string | number>) | undefined;
  className?: string | undefined;
}

const width = 1000;
/** Séries com estilo próprio (cor e traço em process.css, de --color-trend-1 a --color-trend-5). */
export const maxTrendSeries = 5;

/** Linha de uma série em coordenadas do gráfico (eixo y invertido: 100 % no topo). */
export function trendPolyline(
  points: readonly TrendPoint[],
  start: number,
  windowSeconds: number,
  height: number,
): string {
  return points
    .filter(([time]) => time >= start)
    .map(([time, value]) => {
      const x = ((time - start) / windowSeconds) * width;
      const y = height - (Math.min(100, Math.max(0, value)) / 100) * height;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');
}

/**
 * Tendência em % da faixa de cada instrumento: grade em 25, 50 e 75 %, uma linha por série com cor e traço
 * próprios, e a legenda com o mesmo traço e o valor atual.
 */
export function Trend({
  series,
  windowSeconds,
  now,
  label,
  height = 150,
  emptyText,
  valueProps,
  className,
}: TrendProps) {
  const last = Math.max(0, ...series.flatMap((s) => s.points.map(([time]) => time)));
  const end = now ?? last;
  const start = end - windowSeconds;
  const hasPoints = series.some((s) => s.points.length > 0);
  const shown = series.slice(0, maxTrendSeries);

  return (
    <div className={cx('ui-trend', className)}>
      <svg
        className="ui-trend__plot"
        width="100%"
        height={height}
        viewBox={`0 0 ${width} ${height}`}
        preserveAspectRatio="none"
        role="img"
        aria-label={label}
      >
        {[0.25, 0.5, 0.75].map((f) => (
          <path key={f} className="ui-trend__grid" d={`M0 ${height * f} H${width}`} />
        ))}
        {shown.map((s, index) => (
          <polyline
            key={s.id}
            className={`ui-trend__line ui-trend__line--${index + 1}`}
            data-signal={s.id}
            points={trendPolyline(s.points, start, windowSeconds, height)}
          />
        ))}
      </svg>
      {!hasPoints && emptyText && <p className="ui-trend__empty">{emptyText}</p>}
      <ul className="ui-trend__legend">
        {shown.map((s, index) => (
          <li key={s.id} className="ui-trend__legend-item">
            <svg className="ui-trend__swatch" width="24" height="6" aria-hidden="true">
              <path className={`ui-trend__line ui-trend__line--${index + 1}`} d="M0 3 H24" />
            </svg>
            <span>{s.label}</span>
            {(s.valueText || valueProps) && (
              <span className="ui-value" {...valueProps?.(s)}>
                {s.valueText}
              </span>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
