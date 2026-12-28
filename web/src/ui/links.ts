/** Repositório público do projeto (código, validações, arquivos citados nos guias). */
export const repoUrl = 'https://github.com/Saulojo/instrumenta';

/** Documentação no próprio site (T26): guias de conexão e referência, sem login. */
export const docsPath = '/docs';

/** Página de um guia (ex.: `/docs/codesys`), com uma seção opcional (`#2-projeto`). */
export function docPath(slug: string, section?: string): string {
  return `${docsPath}/${slug}${section ? `#${section}` : ''}`;
}

/** Sobre (T27). */
export const aboutPath = '/about';

/** Minhas plantas (T14). */
export const plantsPath = '/plants';

/** Entrar numa planta com um código de convite. */
export const joinPath = '/join';

/** Link de convite, para mandar a alguém. O código vai no fragmento, que não chega ao servidor (D81). */
export function joinLink(code: string): string {
  return `${window.location.origin}${joinPath}#${code}`;
}

/** Página da conta. */
export const accountPath = '/account';

/** Links dos e-mails de confirmação e de recuperação; o servidor os monta (AccountService). */
export const confirmEmailPath = '/account/confirm-email';
export const resetPasswordPath = '/account/reset-password';

/** Entrar e criar conta (T13); depois de entrar, volta para `returnTo`. */
export const loginPath = '/login';
export function loginLink(returnTo?: string): string {
  return returnTo ? `${loginPath}?return=${encodeURIComponent(returnTo)}` : loginPath;
}

/** Caminho da seleção de cenários (T03). */
export const scenariosPath = '/scenarios';
