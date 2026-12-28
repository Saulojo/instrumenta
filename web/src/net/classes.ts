import type {
  ActivityRequest,
  ClassDetails,
  ClassesResponse,
  ClassRequest,
  InjectionRequest,
  InjectionResult,
  PlantSummary,
  TeamsRequest,
} from './contracts.generated';
import { request, requestJson } from './request';

/** Turmas e atividades (Etapa 12). As chamadas lançam `ApiRequestError` com o código do servidor. */
const base = '/api/classes';
const classUrl = (classId: string, action = '') =>
  `${base}/${encodeURIComponent(classId)}${action}`;
const activityUrl = (classId: string, activityId: string, action = '') =>
  classUrl(classId, `/activities/${encodeURIComponent(activityId)}${action}`);

const change = async (path: string, method: 'POST' | 'PUT' | 'DELETE', body?: object) => {
  await request(path, { method, ...(body && { body }) });
};

export const fetchClasses = (signal?: AbortSignal) =>
  requestJson<ClassesResponse>(base, { signal });
export const fetchClass = (classId: string, signal?: AbortSignal) =>
  requestJson<ClassDetails>(classUrl(classId), { signal });
export const createClass = (body: ClassRequest) =>
  requestJson<ClassDetails>(base, { method: 'POST', body });
export const updateClass = (classId: string, body: ClassRequest) =>
  change(classUrl(classId), 'PUT', body);
export const deleteClass = (classId: string) => change(classUrl(classId), 'DELETE');
/** Troca o código de entrada; o anterior deixa de valer. */
export const changeClassCode = (classId: string) => change(classUrl(classId, '/code'), 'POST');
/** Tira um aluno (professor) ou sai da turma (a própria conta). */
export const removeStudent = (classId: string, accountId: string) =>
  change(classUrl(classId, `/students/${encodeURIComponent(accountId)}`), 'DELETE');
/** Troca todas as equipes de uma vez (D88). */
export const setTeams = (classId: string, body: TeamsRequest) =>
  change(classUrl(classId, '/teams'), 'PUT', body);

export const createActivity = (classId: string, body: ActivityRequest) =>
  requestJson<ClassDetails>(classUrl(classId, '/activities'), { method: 'POST', body });
export const updateActivity = (classId: string, activityId: string, body: ActivityRequest) =>
  change(activityUrl(classId, activityId), 'PUT', body);
export const deleteActivity = (classId: string, activityId: string) =>
  change(activityUrl(classId, activityId), 'DELETE');
/** A planta do aluno ou da equipe, em execução; criada na primeira vez. */
export const openActivity = (classId: string, activityId: string) =>
  requestJson<PlantSummary>(activityUrl(classId, activityId, '/open'), { method: 'POST' });
export const closeActivity = (classId: string, activityId: string) =>
  change(activityUrl(classId, activityId, '/close'), 'POST');
export const restartActivity = (classId: string, activityId: string) =>
  change(activityUrl(classId, activityId, '/restart'), 'POST');
/** Falha, retirada de falha ou distúrbio, numa planta ou em todas (D92). */
export const inject = (classId: string, activityId: string, body: InjectionRequest) =>
  requestJson<InjectionResult>(activityUrl(classId, activityId, '/injections'), {
    method: 'POST',
    body,
  });

/** ZIP com um CSV por planta: o último ensaio de cada uma ou, com `all`, todos (D93). */
export const activityTrialsUrl = (classId: string, activityId: string, all = false) =>
  activityUrl(classId, activityId, `/trials.zip${all ? '?all=true' : ''}`);

/** WebSocket do painel do professor (D97). */
export function activityLiveUrl(
  classId: string,
  activityId: string,
  location: Location = window.location,
): string {
  const scheme = location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${scheme}//${location.host}${activityUrl(classId, activityId, '/live')}`;
}
