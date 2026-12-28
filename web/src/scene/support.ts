/**
 * O navegador consegue desenhar a cena 3D (WebGL 2)? Fica fora do módulo da cena para a página saber antes de baixar
 * o Babylon (D107).
 */
export function supports3d(): boolean {
  try {
    const context = document.createElement('canvas').getContext('webgl2');
    // Devolve o contexto na hora: o navegador limita quantos existem ao mesmo tempo.
    context?.getExtension('WEBGL_lose_context')?.loseContext();
    return context !== null;
  } catch {
    return false;
  }
}
