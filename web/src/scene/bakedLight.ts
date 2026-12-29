import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import type { MaterialDefines } from '@babylonjs/core/Materials/materialDefines';
import { Constants } from '@babylonjs/core/Engines/constants';
import { MaterialPluginBase } from '@babylonjs/core/Materials/materialPluginBase';
import type { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import type { BaseTexture } from '@babylonjs/core/Materials/Textures/baseTexture';
import { RawTexture3D } from '@babylonjs/core/Materials/Textures/rawTexture3D';
import type { UniformBuffer } from '@babylonjs/core/Materials/uniformBuffer';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import type { Scene } from '@babylonjs/core/scene';

/** Maior luz que cabe na textura (raiz cúbica) e no vértice (linear): as mesmas de tools/models/caldeira/site.py. */
const mapRange = 4;
const vertexRange = 8;

/** Tabela de cores de tools/models/tone.py: lado do cubo e o log2 da menor e da maior luz. */
const toneSize = 33;
const toneLow = -11;
const toneHigh = 6;

/** Transformação de imagem do Blender (AgX), a mesma dos renders aprovados, numa textura 3D. */
export function createToneTexture(scene: Scene, rgb: Uint8Array): RawTexture3D {
  const count = toneSize ** 3;
  if (rgb.length !== count * 3) throw new Error(`Tabela de cores com ${rgb.length} bytes`);
  const rgba = new Uint8Array(count * 4).fill(255);
  for (let i = 0; i < count; i++) rgba.set(rgb.subarray(i * 3, i * 3 + 3), i * 4);
  const texture = new RawTexture3D(
    rgba,
    toneSize,
    toneSize,
    toneSize,
    Constants.TEXTUREFORMAT_RGBA,
    scene,
    false,
    false,
    Constants.TEXTURE_BILINEAR_SAMPLINGMODE,
  );
  texture.name = 'tom';
  texture.wrapU = Constants.TEXTURE_CLAMP_ADDRESSMODE;
  texture.wrapV = Constants.TEXTURE_CLAMP_ADDRESSMODE;
  texture.wrapR = Constants.TEXTURE_CLAMP_ADDRESSMODE;
  return texture;
}

/**
 * Luz calculada no Blender e gravada no modelo, no lugar das luzes e sombras em tempo real: textura de luz nas
 * superfícies grandes (chega na oclusão do glTF, com a segunda UV) e luz por vértice nas peças (chega na cor do
 * vértice). O reflexo vem do panorama e escurece onde a luz gravada é pouca.
 */
export class BakedLight extends MaterialPluginBase {
  exposure = 0.85;
  /** Relevo da foto também na luz difusa; sem ele, só no reflexo. */
  private relief = true;

  constructor(
    private readonly material: PBRMaterial,
    private readonly tone: BaseTexture,
  ) {
    super(material, 'BakedLight', 200, {
      BAKED_MAP: false,
      BAKED_VERTEX: false,
      BAKED_RELIEF: false,
    });
    material.useAmbientInGrayScale = false;
    material.useRadianceOcclusion = false;
    material.useHorizonOcclusion = false;
    material.forceIrradianceInFragment = true;
    this._enable(true);
  }

  set reliefEnabled(value: boolean) {
    if (this.relief === value) return;
    this.relief = value;
    this.markAllDefinesAsDirty();
  }

  override getClassName(): string {
    return 'BakedLight';
  }

  override prepareDefines(defines: MaterialDefines, _scene: Scene, mesh: AbstractMesh): void {
    const map = this.material.ambientTexture !== null;
    defines.BAKED_MAP = map;
    defines.BAKED_VERTEX = !map && mesh.isVerticesDataPresent(VertexBuffer.ColorKind);
    defines.BAKED_RELIEF = this.relief && this.material.bumpTexture !== null;
  }

  override getSamplers(samplers: string[]): void {
    samplers.push('plantTone');
  }

  override isReadyForSubMesh(): boolean {
    return this.tone.isReady();
  }

  override hasTexture(texture: BaseTexture): boolean {
    return texture === this.tone;
  }

  override getAttributes(attributes: string[], _scene: Scene, mesh: AbstractMesh): void {
    if (mesh.isVerticesDataPresent(VertexBuffer.ColorKind)) attributes.push(VertexBuffer.ColorKind);
  }

  override getUniforms() {
    return {
      ubo: [{ name: 'bakedExposure', size: 1, type: 'float' }],
      fragment: 'uniform float bakedExposure;',
    };
  }

  override bindForSubMesh(uniforms: UniformBuffer): void {
    uniforms.updateFloat('bakedExposure', this.exposure);
    uniforms.setTexture('plantTone', this.tone);
  }

  override getCustomCode(shaderType: string): Record<string, string> | null {
    if (shaderType === 'vertex') {
      return {
        CUSTOM_VERTEX_DEFINITIONS: `
#ifdef BAKED_VERTEX
attribute vec4 color;
varying vec3 vBakedLight;
#endif`,
        CUSTOM_VERTEX_MAIN_END: `
#ifdef BAKED_VERTEX
vBakedLight = color.rgb;
#endif`,
      };
    }
    if (shaderType !== 'fragment') return null;
    return {
      CUSTOM_FRAGMENT_DEFINITIONS: `
#ifdef BAKED_VERTEX
varying vec3 vBakedLight;
#endif
uniform highp sampler3D plantTone;`,
      CUSTOM_FRAGMENT_BEFORE_FINALCOLORCOMPOSITION: `
#if defined(REFLECTION) && !defined(UNLIT)
{
#if defined(BAKED_MAP)
  vec3 baked = aoOut.ambientOcclusionColor;
  baked = baked * baked * baked * ${mapRange.toFixed(1)};
#elif defined(BAKED_VERTEX)
  vec3 baked = vBakedLight * ${vertexRange.toFixed(1)};
#else
  vec3 baked = vec3(0.4);
#endif
  float level = dot(baked, vec3(0.2126, 0.7152, 0.0722));
  float probe = 0.45;
#ifdef USESPHERICALFROMREFLECTIONMAP
  vec3 flatNormal = vec3(reflectionMatrix * vec4(geometricNormalW, 0.0));
#ifdef REFLECTIONMAP_OPPOSITEZ
  flatNormal.z *= -1.0;
#endif
#ifdef INVERTCUBICMAP
  flatNormal.y *= -1.0;
#endif
  vec3 flatLight = computeEnvironmentIrradiance(flatNormal) * vReflectionColor.rgb * vReflectionInfos.x;
  float ahead = max(dot(flatLight, vec3(0.2126, 0.7152, 0.0722)), 0.05);
  vec3 behindLight = computeEnvironmentIrradiance(-flatNormal) * vReflectionColor.rgb * vReflectionInfos.x;
  probe = max(0.5 * (ahead + dot(behindLight, vec3(0.2126, 0.7152, 0.0722))), 0.05);
#ifdef BAKED_RELIEF
  float relief = dot(reflectionOut.environmentIrradiance, vec3(0.2126, 0.7152, 0.0722)) / ahead;
  baked *= clamp(relief, 0.55, 1.5);
#endif
#endif
  finalIrradiance = baked * surfaceAlbedo.rgb;
  // O panorama vale para um ponto só: onde a luz gravada é menor do que lá, o ponto está encoberto, e o reflexo escurece.
  // O ganho iguala o brilho médio dos metais ao dos renders do Blender (docs/validacao/etapa-14b.md).
  finalRadianceScaled *= clamp(level / probe, 0.1, 1.0) * 1.35;
}
#endif`,
      CUSTOM_FRAGMENT_BEFORE_FRAGCOLOR: `
{
  vec3 light = log2(max(finalColor.rgb * bakedExposure, vec3(1e-6)));
  vec3 cell = clamp((light - (${toneLow.toFixed(1)})) / ${(toneHigh - toneLow).toFixed(1)}, 0.0, 1.0);
  finalColor.rgb = texture(plantTone, (cell * ${(toneSize - 1).toFixed(1)} + 0.5) / ${toneSize.toFixed(1)}).rgb;
}`,
    };
  }
}
