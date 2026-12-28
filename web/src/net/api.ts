import type {
  IoMapResponse,
  PlantCreateRequest,
  PlantNameRequest,
  PlantOpenRequest,
  PlantSummary,
  ScenarioSummary,
  TrialSummary,
} from './contracts.generated';
import { request, requestJson } from './request';

export { ApiRequestError, errorCode } from './request';

function plantUrl(plantId: string, action = ''): string {
  return `/api/plants/${encodeURIComponent(plantId)}${action}`;
}

export function fetchScenarios(signal?: AbortSignal): Promise<ScenarioSummary[]> {
  return requestJson('/api/scenarios', { signal });
}

/** Comunicação inicial escolhida ao criar a planta (T04); nulo deixa o padrão do servidor. */
export interface PlantCreateOptions {
  format?: string | null;
  unitId?: number | null;
  /** Nome da planta salva; sem conta, não é usado. */
  name?: string | null;
}

/** Cria uma planta; a IHM sempre grava o ensaio, para o CSV poder ser baixado (RF07). */
export function createPlant(
  scenarioId: string,
  options: PlantCreateOptions = {},
): Promise<PlantSummary> {
  const body: PlantCreateRequest = {
    scenarioId,
    noiseSeed: null,
    record: true,
    format: options.format ?? null,
    unitId: options.unitId ?? null,
    name: options.name ?? null,
  };
  return requestJson('/api/plants', { method: 'POST', body });
}

/** Plantas de quem está usando o site: as salvas da conta e a de visitante deste navegador. */
export function fetchPlants(signal?: AbortSignal): Promise<PlantSummary[]> {
  return requestJson('/api/plants', { signal });
}

/** Retoma uma planta salva; `fromStart` deixa o estado salvo para trás. */
export function openPlant(plantId: string, fromStart = false): Promise<PlantSummary> {
  const body: PlantOpenRequest = { fromStart };
  return requestJson(plantUrl(plantId, '/open'), { method: 'POST', body });
}

export async function renamePlant(plantId: string, name: string): Promise<void> {
  const body: PlantNameRequest = { name };
  await request(plantUrl(plantId), { method: 'PUT', body });
}

export function duplicatePlant(plantId: string, name: string): Promise<PlantSummary> {
  const body: PlantNameRequest = { name };
  return requestJson(plantUrl(plantId, '/duplicate'), { method: 'POST', body });
}

/** Exclui a planta salva, com os ensaios, ou encerra a de visitante. */
export async function deletePlant(plantId: string): Promise<void> {
  await request(plantUrl(plantId), { method: 'DELETE' });
}

/** Ensaios gravados de uma planta salva, do mais novo ao mais antigo. */
export function fetchTrials(plantId: string, signal?: AbortSignal): Promise<TrialSummary[]> {
  return requestJson(plantUrl(plantId, '/trials'), { signal });
}

export function trialUrl(plantId: string, trialId: string): string {
  return plantUrl(plantId, `/trials/${encodeURIComponent(trialId)}`);
}

/** Gravação do ensaio em CSV, desde o último reinício (D34). */
export function recordingUrl(plantId: string): string {
  return plantUrl(plantId, '/recording');
}

/** Mapa de I/O da planta em CSV, no formato e com as faixas atuais (Etapa 8). */
export function ioMapCsvUrl(plantId: string): string {
  return plantUrl(plantId, '/io-map.csv');
}

/** Log da planta em CSV: os eventos do Modbus e as ações de cada pessoa, desde que a sessão começou. */
export function logCsvUrl(plantId: string): string {
  return plantUrl(plantId, '/log.csv');
}

/** Mapa de I/O da planta, para a página de impressão (PDF). */
export function fetchIoMap(plantId: string, signal?: AbortSignal): Promise<IoMapResponse> {
  return requestJson(plantUrl(plantId, '/io-map'), { signal });
}
