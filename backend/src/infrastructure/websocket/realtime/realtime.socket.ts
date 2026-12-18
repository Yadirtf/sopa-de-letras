import { encodePacket, PacketType } from "./socket-io.protocol";
import type { RealtimeNamespace } from "./realtime.namespace";

type Listener = (...args: any[]) => unknown;

export interface Handshake {
  auth: Record<string, any>;
  query: Record<string, string>;
}

/** Un cliente conectado a un espacio (namespace). Misma API que el Socket de socket.io. */
export class RealtimeSocket {
  readonly data: Record<string, any> = {};
  readonly rooms = new Set<string>();
  connected = false;
  private readonly listeners = new Map<string, Listener[]>();

  constructor(
    readonly id: string,
    readonly nsp: RealtimeNamespace,
    readonly handshake: Handshake,
    private readonly sendRaw: (text: string) => void,
    private readonly onDisconnectRequest: (socket: RealtimeSocket) => void
  ) {}

  on(event: string, listener: Listener): this {
    this.listeners.set(event, [...(this.listeners.get(event) ?? []), listener]);
    return this;
  }

  emit(event: string, ...args: unknown[]): boolean {
    if (!this.connected) return false;
    this.sendRaw(encodePacket({ type: PacketType.EVENT, nsp: this.nsp.name, data: [event, ...args] }));
    return true;
  }

  async join(room: string | string[]): Promise<void> {
    for (const name of Array.isArray(room) ? room : [room]) this.nsp.addToRoom(this, name);
  }

  async leave(room: string): Promise<void> {
    this.nsp.removeFromRoom(this, room);
  }

  /** El servidor cierra este socket (el cliente recibe "io server disconnect"). */
  disconnect(): this {
    if (this.connected) this.sendRaw(encodePacket({ type: PacketType.DISCONNECT, nsp: this.nsp.name }));
    this.onDisconnectRequest(this);
    return this;
  }

  /** Llega un evento del cliente; si trae id, el ultimo argumento es la funcion de respuesta (ack). */
  dispatch(event: string, args: unknown[], ackId?: number): void {
    const handlerArgs = [...args];
    if (ackId !== undefined) {
      let answered = false;
      handlerArgs.push((...reply: unknown[]) => {
        if (answered || !this.connected) return;
        answered = true;
        this.sendRaw(encodePacket({ type: PacketType.ACK, nsp: this.nsp.name, id: ackId, data: reply }));
      });
    }
    this.fire(event, ...handlerArgs);
  }

  /** Marca el socket como cerrado y avisa a quien escucha "disconnect". */
  closed(reason: string): void {
    if (!this.connected) return;
    this.connected = false;
    this.nsp.forget(this);
    this.fire("disconnect", reason);
  }

  private fire(event: string, ...args: unknown[]): void {
    for (const listener of this.listeners.get(event) ?? []) {
      try {
        const result = listener(...args);
        if (result instanceof Promise) result.catch((err) => console.error(`[Socket ${event}]`, err));
      } catch (err) {
        console.error(`[Socket ${event}]`, err);
      }
    }
  }
}
