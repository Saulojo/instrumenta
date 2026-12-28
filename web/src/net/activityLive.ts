import { PlantSocketProtocol, type ActivityLiveMessage } from './contracts.generated';
import type { SocketFactory, SocketLike } from './plantSocket';

export type LiveStatus = 'connecting' | 'connected' | 'reconnecting' | 'incompatible';

/** O painel de uma atividade, como chegou, e a tendência curta de cada grupo. */
export interface LiveView {
  status: LiveStatus;
  message: ActivityLiveMessage | null;
  /** Valores recentes de cada grupo (`LiveGroup.key`), um vetor por medição, do mais antigo ao mais novo. */
  trends: ReadonlyMap<string, readonly (readonly number[])[]>;
}

/** Pontos guardados por medição: 2 minutos, a uma mensagem por segundo. */
export const trendPoints = 120;

export interface ActivityLiveOptions {
  createSocket?: SocketFactory;
  /** Espera antes de reconectar, em ms. */
  reconnectMs?: number;
  /** Sem mensagem por este tempo (ms), a conexão é refeita. */
  staleAfterMs?: number;
}

/**
 * Cliente do WebSocket do painel do professor (D97): só recebe, uma mensagem por segundo com a turma inteira.
 * Reconecta sozinho; a tendência curta é montada aqui, com o que chega desde que a página abriu.
 */
export class ActivityLive {
  private view: LiveView = { status: 'connecting', message: null, trends: new Map() };
  private readonly listeners = new Set<() => void>();
  private readonly createSocket: SocketFactory;
  private readonly reconnectMs: number;
  private readonly staleAfterMs: number;
  private socket: SocketLike | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor(
    private readonly url: string,
    options: ActivityLiveOptions = {},
  ) {
    this.createSocket = options.createSocket ?? ((u) => new WebSocket(u));
    this.reconnectMs = options.reconnectMs ?? 1000;
    this.staleAfterMs = options.staleAfterMs ?? 5000;
  }

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  readonly getSnapshot = (): LiveView => this.view;

  start(): void {
    const socket = this.createSocket(this.url);
    this.socket = socket;
    this.after(this.staleAfterMs, () => this.reconnect(socket));
    socket.onmessage = (event: MessageEvent) => {
      if (this.socket !== socket) return;
      this.after(this.staleAfterMs, () => this.reconnect(socket));
      this.receive(JSON.parse(String(event.data)) as ActivityLiveMessage);
    };
    socket.onclose = () => this.reconnect(socket);
  }

  stop(): void {
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = null;
    const socket = this.socket;
    this.socket = null;
    socket?.close(1000);
  }

  private receive(message: ActivityLiveMessage): void {
    if (message.protocolVersion !== PlantSocketProtocol.version) {
      this.stop();
      this.update({ status: 'incompatible' });
      return;
    }
    const trends = new Map<string, readonly (readonly number[])[]>();
    for (const group of message.groups) {
      // Parada, a planta não tem valores: a tendência dela recomeça quando voltar.
      if (group.values.length === 0) continue;
      const before = this.view.trends.get(group.key) ?? [];
      trends.set(
        group.key,
        group.values.map((value, i) => [...(before[i] ?? []), value].slice(-trendPoints)),
      );
    }
    this.update({ status: 'connected', message, trends });
  }

  private reconnect(socket: SocketLike): void {
    if (this.socket !== socket) return;
    this.socket = null;
    socket.close(4000, 'stale');
    this.update({ status: this.view.message ? 'reconnecting' : 'connecting' });
    this.after(this.reconnectMs, () => this.start());
  }

  private after(ms: number, action: () => void): void {
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = setTimeout(action, ms);
  }

  private update(changes: Partial<LiveView>): void {
    this.view = { ...this.view, ...changes };
    for (const listener of this.listeners) listener();
  }
}
