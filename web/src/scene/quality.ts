/** Qualidade gráfica da cena 3D: a escolha fica neste navegador e vale sem recarregar a página. */
export type SceneQuality = 'auto' | 'high' | 'medium' | 'low';
export type QualityLevel = Exclude<SceneQuality, 'auto'>;

export const sceneQualities: readonly SceneQuality[] = ['auto', 'high', 'medium', 'low'];
export const qualityStorageKey = 'instrumenta:scene-quality';

export interface QualitySettings {
  /** Pontos desenhados por ponto da tela, no máximo e no mínimo: acima de 1, as letras pequenas ficam mais nítidas. */
  pixelRatio: number;
  minimumRatio: number;
  /** Nitidez das texturas vistas de lado. */
  anisotropy: number;
  /** Relevo das fotos (riscos, juntas, ferrugem) no reflexo. */
  normalMaps: boolean;
  /** Relevo também na luz difusa. */
  relief: boolean;
}

export const qualitySettings: Record<QualityLevel, QualitySettings> = {
  high: { pixelRatio: 1.5, minimumRatio: 1.4, anisotropy: 16, normalMaps: true, relief: true },
  medium: { pixelRatio: 1, minimumRatio: 1, anisotropy: 8, normalMaps: true, relief: false },
  low: { pixelRatio: 0.7, minimumRatio: 0.7, anisotropy: 1, normalMaps: false, relief: false },
};

const order: readonly QualityLevel[] = ['high', 'medium', 'low'];

export function loadQuality(): SceneQuality {
  try {
    const stored = window.localStorage.getItem(qualityStorageKey);
    return sceneQualities.find((quality) => quality === stored) ?? 'auto';
  } catch {
    return 'auto';
  }
}

export function saveQuality(quality: SceneQuality): void {
  try {
    window.localStorage.setItem(qualityStorageKey, quality);
  } catch {
    // Sem localStorage, a escolha vale só nesta página.
  }
}

/**
 * Qualidade automática: começa na alta e desce um nível quando a cena fica lenta. Não volta a subir, para a imagem não
 * ficar trocando de aparência.
 */
export class AutoQuality {
  level: QualityLevel = 'high';
  private elapsedS = 0;
  private frames = 0;
  private settleS = 1;

  constructor(private readonly minimumFps = 45) {}

  /** Conta um quadro. Devolve o nível novo quando ele muda. */
  frame(seconds: number): QualityLevel | null {
    // Um quadro muito longo é a aba voltando ou uma troca de nível, e não a velocidade da placa.
    if (seconds > 0.5) return null;
    if (this.settleS > 0) {
      this.settleS -= seconds;
      return null;
    }
    this.elapsedS += seconds;
    this.frames += 1;
    if (this.elapsedS < 2) return null;
    const fps = this.frames / this.elapsedS;
    this.elapsedS = 0;
    this.frames = 0;
    const lower = order[order.indexOf(this.level) + 1];
    if (fps >= this.minimumFps || !lower) return null;
    this.level = lower;
    this.settleS = 1;
    return lower;
  }
}
