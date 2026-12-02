import { useId, type ReactNode } from 'react';
import { cx } from '../components/cx';

/*
 * Símbolos de processo próprios, no estilo da ISA-5.1 (D48): traço em equipment, sem gradiente nem sombra
 * (ISA-101 I5). Cada símbolo é um grupo SVG posicionado por x e y, para o sinóptico desenhar tudo num só <svg>;
 * SymbolFigure embrulha um símbolo sozinho (catálogo, legendas).
 */

interface Placement {
  x?: number | undefined;
  y?: number | undefined;
  className?: string | undefined;
}

function translate(x = 0, y = 0): string | undefined {
  return x === 0 && y === 0 ? undefined : `translate(${x} ${y})`;
}

/** Tamanho de cada símbolo (unidades do SVG), para quem monta o sinóptico. */
export const symbolSize = {
  pump: { width: 72, height: 56 },
  valve: { width: 56, height: 48 },
  balloon: { width: 56, height: 56 },
} as const;

export interface PumpSymbolProps extends Placement {
  /** Em operação: preenchido em cinza-escuro (sem verde, ISA-101 C4). */
  running?: boolean | undefined;
}

/** Bomba centrífuga: círculo com a saída tangente no topo. */
export function PumpSymbol({ x, y, running = false, className }: PumpSymbolProps) {
  return (
    <g
      className={cx('ui-sym', running && 'ui-sym--on', className)}
      transform={translate(x, y)}
      data-running={running}
    >
      <path className="ui-sym__line" d="M4 30 H10" />
      <path className="ui-sym__line" d="M30 10 H68" />
      <circle className="ui-sym__body" cx="30" cy="30" r="20" />
    </g>
  );
}

/** Válvula de controle: corpo em gravata-borboleta, haste e atuador de diafragma. */
export function ControlValveSymbol({ x, y, className }: Placement) {
  return (
    <g className={cx('ui-sym', className)} transform={translate(x, y)}>
      <path className="ui-sym__body" d="M4 22 L28 34 L52 22 L52 46 L28 34 L4 46 Z" />
      <path className="ui-sym__line" d="M28 34 V14" />
      <path className="ui-sym__body" d="M15 14 A13 11 0 0 1 41 14 Z" />
    </g>
  );
}

export interface InstrumentBalloonProps extends Placement {
  /** Letras de identificação (ex.: "LT", "LSHH"). */
  letters: string;
  /** Número da malha (ex.: "101"). */
  loop: string;
  /** Linha horizontal: instrumento no painel, acessível ao operador (ISA-5.1). Sem ela: no campo. */
  panel?: boolean | undefined;
  /** Raio do balão (padrão 24). */
  radius?: number | undefined;
}

/** Balão de instrumento (ISA-5.1): letras em cima, número da malha embaixo. */
export function InstrumentBalloonSymbol({
  x,
  y,
  letters,
  loop,
  panel = false,
  radius = 24,
  className,
}: InstrumentBalloonProps) {
  const c = radius + 4;
  return (
    <g className={cx('ui-sym', className)} transform={translate(x, y)}>
      <circle className="ui-sym__balloon" cx={c} cy={c} r={radius} />
      {panel && <path className="ui-sym__line" d={`M${c - radius} ${c} H${c + radius}`} />}
      <text className="ui-sym__balloon-text" x={c} y={c - 3}>
        {letters}
      </text>
      <text className="ui-sym__balloon-text ui-sym__balloon-text--number" x={c} y={c + 13}>
        {loop}
      </text>
    </g>
  );
}

export interface DrumSymbolProps extends Placement {
  width: number;
  height: number;
  /** Nível de 0 (vazio) a 1 (cheio). A água em cor clara; o nível em traço escuro. */
  level: number;
}

/** Tubulão (vaso horizontal) com a água e a linha do nível. */
export function DrumSymbol({ x, y, width, height, level, className }: DrumSymbolProps) {
  const clipId = useId();
  const fraction = Math.min(1, Math.max(0, Number.isFinite(level) ? level : 0));
  const levelY = height - fraction * height;
  const radius = height / 2;
  return (
    <g className={cx('ui-sym', className)} transform={translate(x, y)} data-level={fraction}>
      <clipPath id={clipId}>
        <rect x="0" y="0" width={width} height={height} rx={radius} />
      </clipPath>
      <rect className="ui-sym__body" x="0" y="0" width={width} height={height} rx={radius} />
      <g clipPath={`url(#${clipId})`}>
        <rect className="ui-sym__water" x="0" y={levelY} width={width} height={height - levelY} />
        <path className="ui-sym__level" d={`M0 ${levelY} H${width}`} />
      </g>
      <rect className="ui-sym__line" x="0" y="0" width={width} height={height} rx={radius} />
    </g>
  );
}

export interface SymbolFigureProps {
  width: number;
  height: number;
  /** Nome acessível do desenho. */
  label: string;
  children: ReactNode;
  className?: string | undefined;
}

/** Um símbolo sozinho num <svg> com nome acessível. */
export function SymbolFigure({ width, height, label, children, className }: SymbolFigureProps) {
  return (
    <svg
      className={className}
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      role="img"
      aria-label={label}
    >
      {children}
    </svg>
  );
}
