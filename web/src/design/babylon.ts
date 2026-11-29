import { tokens, type ThemeName } from './tokens';

/**
 * Estilos dos painéis 3D e VR (Babylon GUI), feitos dos mesmos tokens do site (D48). Etapa D2 define; as
 * Etapas 14 (cena 3D) e 19 (VR) aplicam. Não importa o Babylon: são objetos simples com os nomes das
 * propriedades dos controles do Babylon GUI (`Rectangle`, `TextBlock`, `Button`), que quem cria o controle
 * copia com `Object.assign(control, style)`.
 *
 * Tamanhos em pixels da textura do GUI (1 rem = 16 px). Como manda a identidade visual (D48), os painéis usam
 * o raio de 12 px e, em VR, os alvos de apontar têm 64 px (`size.target-vr`).
 */

/** Propriedades de `Rectangle` (painel, botão, faixa de alarme). */
export interface BabylonBoxStyle {
  background: string;
  color: string;
  thickness: number;
  cornerRadius: number;
  paddingLeftInPixels: number;
  paddingRightInPixels: number;
  paddingTopInPixels: number;
  paddingBottomInPixels: number;
  shadowColor?: string;
  shadowBlur?: number;
  shadowOffsetY?: number;
}

/** Propriedades de `TextBlock`. */
export interface BabylonTextStyle {
  color: string;
  fontFamily: string;
  fontSizeInPixels: number;
  fontWeight: string;
}

export interface BabylonGuiTheme {
  theme: ThemeName;
  panel: BabylonBoxStyle;
  /** Título do painel (ex.: "LT-101 · Nível do tubulão"). */
  title: BabylonTextStyle;
  text: BabylonTextStyle;
  muted: BabylonTextStyle;
  /** Valor de processo: mono, dígitos de mesma largura (ISA-101 I1). */
  value: BabylonTextStyle;
  /** Valor grande do faceplate. */
  valueLarge: BabylonTextStyle;
  button: BabylonBoxStyle & { heightInPixels: number; hoverBackground: string };
  buttonPrimary: BabylonBoxStyle & {
    heightInPixels: number;
    hoverBackground: string;
    textColor: string;
  };
  /** Contorno de foco (navegação por teclado ou controle de VR). */
  focus: { color: string; thickness: number };
  /** Faixa de alarme por prioridade (D50): fundo claro, borda e texto da prioridade. Nunca só a cor. */
  alarm: Record<
    1 | 2 | 3,
    { background: string; color: string; textColor: string; thickness: number }
  >;
  forced: { background: string; color: string; thickness: number };
  fault: { background: string; color: string; thickness: number };
  /** Cores das linhas de tendência, na ordem (o traço diferencia; o Babylon não tem traço tracejado no GUI). */
  trends: readonly string[];
  /** Alvos mínimos: tela (mouse e toque) e VR (apontar com o controle ou a mão). */
  target: { screen: number; vr: number };
}

const remPx = 16;

/** "1.5rem" → 24; "12px" → 12; número fica como está. */
export function toPixels(value: string | number): number {
  if (typeof value === 'number') return value;
  const number = Number.parseFloat(value);
  return value.trim().endsWith('rem') ? number * remPx : number;
}

/** Sombra CSS "x y blur cor" → propriedades do Babylon. */
function shadow(
  css: string,
): Pick<BabylonBoxStyle, 'shadowColor' | 'shadowBlur' | 'shadowOffsetY'> {
  const match = /^(\S+)\s+(\S+)\s+(\S+)\s+(.+)$/.exec(css);
  if (!match) return {};
  return {
    shadowOffsetY: toPixels(match[2] ?? '0'),
    shadowBlur: toPixels(match[3] ?? '0'),
    shadowColor: match[4] ?? '',
  };
}

function padding(value: string) {
  const px = toPixels(value);
  return {
    paddingLeftInPixels: px,
    paddingRightInPixels: px,
    paddingTopInPixels: px,
    paddingBottomInPixels: px,
  };
}

/** Estilos do Babylon GUI para o tema claro ou escuro. */
export function babylonGuiTheme(theme: ThemeName): BabylonGuiTheme {
  const c = tokens.color[theme];
  const font = tokens.font;
  const size = tokens['font-size'];
  const border = toPixels(tokens['line-width'].border);
  const emphasis = toPixels(tokens['line-width'].emphasis);
  const text = (
    color: string,
    fontSize: string,
    weight: number,
    family: string = font['family-base'],
  ): BabylonTextStyle => ({
    color,
    fontFamily: family,
    fontSizeInPixels: toPixels(fontSize),
    fontWeight: String(weight),
  });
  const box = (
    background: string,
    color: string,
    pad: string = tokens.space['2'],
  ): BabylonBoxStyle => ({
    background,
    color,
    thickness: border,
    cornerRadius: toPixels(tokens.radius.md),
    ...padding(pad),
  });

  return {
    theme,
    panel: {
      ...box(c.surface, c.border, tokens.space['4']),
      cornerRadius: toPixels(tokens.radius.lg),
      ...shadow(tokens.shadow.popover),
    },
    title: text(c.text, size.lg, font['weight-bold']),
    text: text(c.text, size.md, font['weight-regular']),
    muted: text(c['text-muted'], size.sm, font['weight-regular']),
    value: text(c.text, size.lg, font['weight-bold'], font['family-mono']),
    valueLarge: text(c.text, size['value-lg'], font['weight-bold'], font['family-mono']),
    button: {
      ...box(c.surface, c['border-strong']),
      heightInPixels: toPixels(tokens.size['control-md']),
      hoverBackground: c['surface-sunken'],
    },
    buttonPrimary: {
      ...box(c.accent, c.accent),
      heightInPixels: toPixels(tokens.size['control-md']),
      hoverBackground: c['accent-hover'],
      textColor: c['on-accent'],
    },
    focus: { color: c.focus, thickness: toPixels(tokens['line-width'].focus) },
    alarm: {
      1: {
        background: c['alarm-1-surface'],
        color: c['alarm-1'],
        textColor: c['alarm-1-text'],
        thickness: emphasis,
      },
      2: {
        background: c['alarm-2-surface'],
        color: c['alarm-2-edge'],
        textColor: c['alarm-2-text'],
        thickness: emphasis,
      },
      3: {
        background: c['alarm-3-surface'],
        color: c['alarm-3-edge'],
        textColor: c['alarm-3-text'],
        thickness: emphasis,
      },
    },
    forced: { background: c['forced-surface'], color: c.forced, thickness: emphasis },
    fault: { background: c['fault-surface'], color: c.fault, thickness: emphasis },
    trends: [c['trend-1'], c['trend-2'], c['trend-3'], c['trend-4'], c['trend-5']],
    target: { screen: toPixels(tokens.size['target-min']), vr: toPixels(tokens.size['target-vr']) },
  };
}
