import type {
  ActiveAlarm,
  ForcedInputInfo,
  IncompatibleMessage,
  InstrumentFaultInfo,
  LogEntryInfo,
  ModbusStatusMessage,
  MonitorLayoutMessage,
  MonitorMessage,
  MonitorWriteInfo,
  PresentPersonInfo,
  ServerMessage,
  SettingsMessage,
  StateMessage,
  UpdateSettingsCommand,
  WelcomeMessage,
  WriteConflictInfo,
} from './contracts.generated';
import { SessionHistory, type SessionHistoryOptions, type TrendPoint } from './sessionHistory';
import {
  PlantSocket,
  plantSocketUrl,
  type ConnectionStatus,
  type PlantSocketOptions,
} from './plantSocket';

export type { TrendPoint } from './sessionHistory';

/** O que a IHM mostra de uma planta; trocado por inteiro a cada mudança (para o React). */
export interface PlantView {
  status: ConnectionStatus;
  welcome: WelcomeMessage | null;
  state: StateMessage | null;
  modbus: ModbusStatusMessage | null;
  alarms: readonly ActiveAlarm[];
  /** Último código de erro recebido do servidor (fatal ou não). */
  errorCode: string | null;
  incompatible: IncompatibleMessage | null;
  /**
   * Histórico da sessão (D47), do mais antigo ao mais novo: o que o servidor mandou ao conectar e os estados
   * seguintes. O mesmo vetor cresce no lugar; `historyLength` muda a cada ponto novo.
   */
  history: readonly TrendPoint[];
  historyLength: number;
  /** Configurações de comunicação (Etapa 8). */
  settings: SettingsMessage | null;
  /** Entradas forçadas. */
  forced: readonly ForcedInputInfo[];
  /** Linhas do monitor de registradores (só com o monitor ligado). */
  monitorLayout: MonitorLayoutMessage | null;
  /** Valores mais recentes do monitor. */
  monitor: MonitorMessage | null;
  /** Última escrita conhecida em cada linha do monitor. */
  monitorWrites: readonly MonitorWriteInfo[];
  /** Log da planta, do mais antigo ao mais novo (até `logLimit` eventos). */
  log: readonly LogEntryInfo[];
  /** Quem está com a planta aberta, na ordem em que chegou. */
  present: readonly PresentPersonInfo[];
  /** Falhas de instrumento que esta conexão pode ver: as avisadas ou, para o professor, todas (D89). */
  faults: readonly InstrumentFaultInfo[];
  /** Pontos que mais de um mestre está escrevendo (D84). */
  conflicts: readonly WriteConflictInfo[];
  /** Quando a planta de visitante termina, no relógio desta página (ms); nulo numa planta sem prazo. */
  expiresAt: number | null;
}

/** Campos de configuração que a tela pode mudar; os ausentes ficam como estão. */
export type SettingsChanges = Partial<Omit<UpdateSettingsCommand, 'type'>>;

/** Ações de pessoas e eventos do Modbus que o servidor guarda no log, no máximo (D83). */
export const logActionLimit = 1000;
export const logEventLimit = 500;

/** Eventos do log guardados na IHM, no máximo. */
export const logLimit = logActionLimit + logEventLimit;

export interface PlantStoreOptions extends PlantSocketOptions {
  /** URL do WebSocket; por padrão, a da planta no host da página. */
  url?: string;
  /** Redução do histórico (os testes encurtam a janela recente). */
  history?: SessionHistoryOptions;
}

const initialView: PlantView = {
  status: 'connecting',
  welcome: null,
  state: null,
  modbus: null,
  alarms: [],
  errorCode: null,
  incompatible: null,
  history: [],
  historyLength: 0,
  settings: null,
  forced: [],
  monitorLayout: null,
  monitor: null,
  monitorWrites: [],
  log: [],
  present: [],
  faults: [],
  conflicts: [],
  expiresAt: null,
};

/**
 * Estado de uma planta na IHM, alimentado pelo WebSocket. Não calcula nada da planta (D01): só guarda o que
 * o servidor manda. A tendência recomeça quando a planta é reiniciada (o número do reinício muda).
 */
export class PlantStore {
  private view: PlantView = initialView;
  private readonly listeners = new Set<() => void>();
  private readonly socket: PlantSocket;
  private readonly history: SessionHistory;
  private run: number | null = null;
  private monitorEnabled = false;

  constructor(
    readonly plantId: string,
    options: PlantStoreOptions = {},
  ) {
    this.history = new SessionHistory(options.history);
    this.socket = new PlantSocket(
      options.url ?? plantSocketUrl(plantId),
      {
        onStatus: (status) => this.update({ status }),
        onMessage: (message) => this.handle(message),
      },
      options,
    );
  }

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  readonly getSnapshot = (): PlantView => this.view;

  start(): void {
    this.socket.start();
  }

  stop(): void {
    this.socket.stop();
  }

  setDisturbance(input: string, value: number): boolean {
    return this.socket.send({ type: 'setDisturbance', input, value });
  }

  restart(): boolean {
    return this.socket.send({ type: 'restart' });
  }

  acceptPairing(requestId: string): boolean {
    return this.socket.send({ type: 'acceptPairing', requestId });
  }

  refusePairing(requestId: string): boolean {
    return this.socket.send({ type: 'refusePairing', requestId });
  }

  revokeMaster(address: string): boolean {
    return this.socket.send({ type: 'revokeMaster', address });
  }

  /** Muda as configurações dadas; o servidor responde com `settings` (ou com um erro). */
  updateSettings(changes: SettingsChanges): boolean {
    return this.socket.send({
      type: 'updateSettings',
      format: changes.format ?? null,
      wordOrder: changes.wordOrder ?? null,
      watchdogEnabled: changes.watchdogEnabled ?? null,
      watchdogTimeoutSeconds: changes.watchdogTimeoutSeconds ?? null,
      diagnosticsEnabled: changes.diagnosticsEnabled ?? null,
      unitId: changes.unitId ?? null,
      masterPolicy: changes.masterPolicy ?? null,
    });
  }

  forceInput(area: string, signal: string, value: number): boolean {
    return this.socket.send({ type: 'forceInput', area, signal, value });
  }

  releaseInput(area: string, signal: string): boolean {
    return this.socket.send({ type: 'releaseInput', area, signal });
  }

  /** Tira da tela o último erro (não fatal) do servidor. */
  dismissError(): void {
    this.update({ errorCode: null });
  }

  pause(): boolean {
    return this.socket.send({ type: 'pause' });
  }

  resume(): boolean {
    return this.socket.send({ type: 'resume' });
  }

  /**
   * Liga ou desliga o monitor de registradores. Fica ligado também depois de uma reconexão (o pedido é
   * repetido a cada `welcome`).
   */
  setMonitor(enabled: boolean): void {
    this.monitorEnabled = enabled;
    this.socket.send({ type: 'subscribeMonitor', enabled });
    if (!enabled) this.update({ monitorLayout: null, monitor: null, monitorWrites: [] });
  }

  private handle(message: ServerMessage): void {
    switch (message.type) {
      case 'welcome':
        this.update({
          welcome: message,
          errorCode: null,
          // O servidor manda o tempo que falta, e não a hora: o relógio deste computador pode estar errado.
          expiresAt:
            message.remainingSeconds === null ? null : Date.now() + message.remainingSeconds * 1000,
        });
        if (this.monitorEnabled) this.socket.send({ type: 'subscribeMonitor', enabled: true });
        break;
      case 'settings':
        this.update({ settings: message });
        break;
      case 'forced':
        this.update({ forced: message.inputs });
        break;
      case 'monitorLayout':
        this.update({ monitorLayout: message, monitor: null, monitorWrites: [] });
        break;
      case 'monitor':
        this.update(
          message.writes === null
            ? { monitor: message }
            : { monitor: message, monitorWrites: message.writes },
        );
        break;
      case 'log':
        this.update({ log: mergeLog(message.reset ? [] : this.view.log, message.entries) });
        break;
      case 'presence':
        this.update({ present: message.people });
        break;
      case 'faults':
        this.update({ faults: message.faults });
        break;
      case 'conflicts':
        this.update({ conflicts: message.conflicts });
        break;
      case 'state':
        this.addState(message);
        break;
      case 'history':
        this.run = message.run;
        this.history.replace(
          message.times.map((time, i) => ({
            time,
            inputs: message.inputs[i] ?? [],
            outputs: message.outputs[i] ?? [],
          })),
        );
        this.update({
          history: this.history.points,
          historyLength: this.history.points.length,
        });
        break;
      case 'modbus':
        this.update({ modbus: message });
        break;
      case 'alarms':
        this.update({ alarms: message.active });
        break;
      case 'incompatible':
        this.update({ incompatible: message });
        break;
      case 'error':
        this.update({ errorCode: message.code });
        break;
    }
  }

  private addState(state: StateMessage): void {
    if (this.run !== state.run) {
      this.run = state.run;
      this.history.clear();
    }
    this.history.add({ time: state.time, inputs: state.inputs, outputs: state.outputs });
    this.update({
      state,
      history: this.history.points,
      historyLength: this.history.points.length,
    });
  }

  private update(changes: Partial<PlantView>): void {
    this.view = { ...this.view, ...changes };
    for (const listener of this.listeners) listener();
  }
}

/**
 * Junta eventos novos ao log: um evento agrupado de novo (mesmo `id`) sai da posição antiga e vai para o fim.
 * Guarda os `logLimit` mais recentes, em ordem de sequência.
 */
export function mergeLog(
  current: readonly LogEntryInfo[],
  entries: readonly LogEntryInfo[],
): LogEntryInfo[] {
  const ids = new Set(entries.map((e) => e.id));
  const merged = [...current.filter((e) => !ids.has(e.id)), ...entries].sort(
    (a, b) => a.sequence - b.sequence,
  );
  return merged.length > logLimit ? merged.slice(merged.length - logLimit) : merged;
}

/** Se a entrada está forçada. */
export function isForced(
  forced: readonly ForcedInputInfo[],
  area: string,
  signal: string,
): ForcedInputInfo | undefined {
  return forced.find((f) => f.area === area && f.signal === signal);
}

/** Se há mestre Modbus autorizado e conectado. */
export function isMasterConnected(modbus: ModbusStatusMessage | null): boolean {
  return modbus?.connections.some((c) => c.authorized) ?? false;
}
