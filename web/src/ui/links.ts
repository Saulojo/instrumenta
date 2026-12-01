/** Repositório público do projeto (código, validações, arquivos citados nos guias). */
export const repoUrl = 'https://github.com/Saulojo/industrialsim-web';

/** Documentação no próprio site (T26): guias de conexão e referência, sem login. */
export const docsPath = '/docs';

/** Página de um guia (ex.: `/docs/codesys`), com uma seção opcional (`#2-projeto`). */
export function docPath(slug: string, section?: string): string {
  return `${docsPath}/${slug}${section ? `#${section}` : ''}`;
}

/** Caminho da seleção de cenários (T03). */
export const scenariosPath = '/scenarios';
