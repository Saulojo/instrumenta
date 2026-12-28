import type {
  AccountDetails,
  ChangePasswordRequest,
  ConfirmEmailRequest,
  DeleteAccountRequest,
  EmailRequest,
  LoginRequest,
  RegisterRequest,
  ResetPasswordRequest,
  SessionResponse,
  UpdateAccountRequest,
} from './contracts.generated';
import { request, requestJson } from './request';

/** API das contas (Etapa 10). As chamadas lançam `ApiRequestError` com o código do servidor. */
const base = '/api/account';

const post = async (path: string, body?: object) => {
  await request(`${base}${path}`, { method: 'POST', ...(body && { body }) });
};

export const fetchSession = (signal?: AbortSignal) =>
  requestJson<SessionResponse>(`${base}/session`, { signal });
export const login = (body: LoginRequest) => post('/login', body);
export const logout = () => post('/logout');
export const register = (body: RegisterRequest) => post('/register', body);
export const resendConfirmation = (body: EmailRequest) => post('/resend-confirmation', body);
export const forgotPassword = (body: EmailRequest) => post('/forgot-password', body);
export const confirmEmail = (body: ConfirmEmailRequest) => post('/confirm-email', body);
export const resetPassword = (body: ResetPasswordRequest) => post('/reset-password', body);

export const fetchAccount = (signal?: AbortSignal) => requestJson<AccountDetails>(base, { signal });
export const updateAccount = (body: UpdateAccountRequest) =>
  requestJson<AccountDetails>(base, { method: 'PUT', body });
export const changePassword = (body: ChangePasswordRequest) => post('/change-password', body);
export const deleteAccount = (body: DeleteAccountRequest) => post('/delete', body);
export const unlinkProvider = async (provider: string) => {
  await request(`${base}/logins/${encodeURIComponent(provider)}`, { method: 'DELETE' });
};

export const exportUrl = `${base}/export`;

/**
 * Endereço do login social, para um formulário POST do navegador (a página sai do site e volta). Com `link`, liga
 * o serviço à conta da sessão em vez de entrar.
 */
export function externalUrl(provider: string, returnUrl: string, link = false): string {
  const query = new URLSearchParams({ returnUrl, ...(link && { link: 'true' }) });
  return `${base}/external/${encodeURIComponent(provider)}?${query}`;
}
