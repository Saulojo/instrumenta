import type {
  CreateCodeRequest,
  EmailRequest,
  JoinedPlant,
  PlantInviteInfo,
  ReceivedInvite,
  RedeemCodeRequest,
  RedeemedCode,
  SharingResponse,
} from './contracts.generated';
import { request, requestJson } from './request';

/** Compartilhamento de plantas (Etapa 11). As chamadas lançam `ApiRequestError` com o código do servidor. */
const plantUrl = (plantId: string, action: string) =>
  `/api/plants/${encodeURIComponent(plantId)}${action}`;
const inviteUrl = (inviteId: string, action: string) =>
  `/api/invites/${encodeURIComponent(inviteId)}${action}`;

/** Pessoas com acesso à planta e convites ativos. */
export const fetchSharing = (plantId: string, signal?: AbortSignal) =>
  requestJson<SharingResponse>(plantUrl(plantId, '/sharing'), { signal });

export const createCode = (plantId: string, body: CreateCodeRequest) =>
  requestJson<PlantInviteInfo>(plantUrl(plantId, '/codes'), { method: 'POST', body });

/** Convida um e-mail; a resposta é a mesma haja ou não uma conta com ele. */
export async function inviteEmail(plantId: string, email: string): Promise<void> {
  const body: EmailRequest = { email };
  await request(plantUrl(plantId, '/email-invites'), { method: 'POST', body });
}

export async function revokeInvite(plantId: string, inviteId: string): Promise<void> {
  await request(plantUrl(plantId, `/invites/${encodeURIComponent(inviteId)}`), {
    method: 'DELETE',
  });
}

/** Remove uma pessoa (quem criou a planta) ou sai dela (a própria conta). */
export async function removePerson(plantId: string, accountId: string): Promise<void> {
  await request(plantUrl(plantId, `/people/${encodeURIComponent(accountId)}`), {
    method: 'DELETE',
  });
}

/** Entra numa planta ou numa turma com um código (D94). */
export function redeemCode(code: string): Promise<RedeemedCode> {
  const body: RedeemCodeRequest = { code };
  return requestJson('/api/invites/redeem', { method: 'POST', body });
}

/** Convites feitos para o e-mail da conta, esperando resposta. */
export const fetchInvites = (signal?: AbortSignal) =>
  requestJson<ReceivedInvite[]>('/api/invites', { signal });

export const acceptInvite = (inviteId: string) =>
  requestJson<JoinedPlant>(inviteUrl(inviteId, '/accept'), { method: 'POST' });

export async function declineInvite(inviteId: string): Promise<void> {
  await request(inviteUrl(inviteId, '/decline'), { method: 'POST' });
}
