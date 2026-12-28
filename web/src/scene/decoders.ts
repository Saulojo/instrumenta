import { MeshoptCompression } from '@babylonjs/core/Meshes/Compression/meshoptCompression';
import { KhronosTextureContainer2 } from '@babylonjs/core/Misc/khronosTextureContainer2';
import { applyConfig } from '@babylonjs/core/Misc/khronosTextureContainer2Worker';
import * as ktx2 from '@babylonjs/ktx2decoder';
import meshoptUrl from '@babylonjs/core/assets/meshopt/meshopt_decoder.js?url';
import astcUrl from '@babylonjs/ktx2decoder/wasm/uastc_astc.wasm?url';
import bc7Url from '@babylonjs/ktx2decoder/wasm/uastc_bc7.wasm?url';
import r8Url from '@babylonjs/ktx2decoder/wasm/uastc_r8_unorm.wasm?url';
import rg8Url from '@babylonjs/ktx2decoder/wasm/uastc_rg8_unorm.wasm?url';
import rgbaSrgbUrl from '@babylonjs/ktx2decoder/wasm/uastc_rgba8_srgb_v2.wasm?url';
import rgbaUnormUrl from '@babylonjs/ktx2decoder/wasm/uastc_rgba8_unorm_v2.wasm?url';
import zstdUrl from '@babylonjs/ktx2decoder/wasm/zstddec.wasm?url';

/**
 * Decodificadores de malha (Meshopt) e de textura (KTX2) servidos pelo próprio site: por padrão, o Babylon os busca na
 * CDN dele, e o site não faz pedidos a terceiros (D48, D107).
 */
export function configureDecoders(): void {
  const absolute = (url: string) => new URL(url, window.location.href).href;
  MeshoptCompression.Configuration = { decoder: { url: absolute(meshoptUrl) } };

  // O módulo do decodificador já vem no pacote da cena; sem workers, ele não é baixado de novo como script.
  Object.assign(globalThis, { KTX2DECODER: ktx2 });
  KhronosTextureContainer2.DefaultNumWorkers = 0;
  // Sem o segundo argumento, vale o módulo global acima.
  applyConfig({
    wasmBaseUrl: '',
    jsDecoderModule: '',
    wasmUASTCToASTC: absolute(astcUrl),
    wasmUASTCToBC7: absolute(bc7Url),
    wasmUASTCToRGBA_UNORM: absolute(rgbaUnormUrl),
    wasmUASTCToRGBA_SRGB: absolute(rgbaSrgbUrl),
    wasmUASTCToR8_UNORM: absolute(r8Url),
    wasmUASTCToRG8_UNORM: absolute(rg8Url),
    jsMSCTranscoder: '',
    wasmMSCTranscoder: '',
    wasmZSTDDecoder: absolute(zstdUrl),
  });
}
