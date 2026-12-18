import { decodePacket, encodePacket, EnginePacket, PacketType, SocketPacket } from "./socket-io.protocol";
import { RealtimeSocket } from "./realtime.socket";
import type { RealtimeServer } from "./realtime.server";

/** Lo minimo que necesitamos del WebSocket (asi el servidor no depende de Cloudflare). */
export interface RealtimeTransport {
  send(text: string): void;
  close(code?: number, reason?: string): void;
}

export const PING_INTERVAL_MS = 25_000;
export const PING_TIMEOUT_MS = 20_000;

/**
 * Una conexion Engine.IO (un WebSocket). Puede llevar varios espacios a la vez
 * (multiplexado); cada uno es un RealtimeSocket distinto.
 */
export class EngineConnection {
  private readonly sockets = new Map<string, RealtimeSocket>();
  private heartbeat: ReturnType<typeof setInterval> | null = null;
  private lastPong = Date.now();
  private open = true;

  constructor(
    readonly sid: string,
    private readonly server: RealtimeServer,
    private readonly transport: RealtimeTransport,
    private readonly query: Record<string, string>
  ) {
    const handshake = { sid, upgrades: [], pingInterval: PING_INTERVAL_MS, pingTimeout: PING_TIMEOUT_MS, maxPayload: 1_000_000 };
    this.transport.send(EnginePacket.OPEN + JSON.stringify(handshake));
    this.heartbeat = setInterval(() => this.ping(), PING_INTERVAL_MS);
  }

  onMessage(text: string): void {
    const kind = text.charAt(0);
    if (kind === EnginePacket.PONG) this.lastPong = Date.now();
    else if (kind === EnginePacket.PING) this.transport.send(EnginePacket.PONG + text.slice(1));
    else if (kind === EnginePacket.CLOSE) this.onClose("client namespace disconnect");
    else if (kind === EnginePacket.MESSAGE) this.onSocketPacket(text.slice(1));
  }

  onClose(reason = "transport close"): void {
    if (!this.open) return;
    this.open = false;
    if (this.heartbeat) clearInterval(this.heartbeat);
    for (const socket of [...this.sockets.values()]) socket.closed(reason);
    this.sockets.clear();
    this.server.dropConnection(this.sid);
  }

  private ping(): void {
    if (Date.now() - this.lastPong > PING_INTERVAL_MS + PING_TIMEOUT_MS) {
      this.transport.close(1000, "ping timeout");
      this.onClose("ping timeout");
      return;
    }
    this.transport.send(EnginePacket.PING);
  }

  private send(packet: SocketPacket): void {
    if (this.open) this.transport.send(encodePacket(packet));
  }

  private onSocketPacket(raw: string): void {
    let packet: SocketPacket;
    try {
      packet = decodePacket(raw);
    } catch (err) {
      console.warn("[Realtime] Paquete invalido:", (err as Error).message);
      return;
    }
    const socket = this.sockets.get(packet.nsp);
    if (packet.type === PacketType.CONNECT) void this.connectNamespace(packet);
    else if (packet.type === PacketType.DISCONNECT && socket) {
      this.sockets.delete(packet.nsp);
      socket.closed("client namespace disconnect");
    } else if (packet.type === PacketType.EVENT && socket) {
      const [event, ...args] = packet.data as [string, ...unknown[]];
      socket.dispatch(event, args, packet.id);
    }
  }

  private async connectNamespace(packet: SocketPacket): Promise<void> {
    const nsp = this.server.namespace(packet.nsp);
    if (!nsp) {
      this.send({ type: PacketType.CONNECT_ERROR, nsp: packet.nsp, data: { message: "Invalid namespace" } });
      return;
    }
    const auth = packet.data && typeof packet.data === "object" ? (packet.data as Record<string, any>) : {};
    const socket = new RealtimeSocket(
      crypto.randomUUID(),
      nsp,
      { auth, query: this.query },
      (text) => this.open && this.transport.send(text),
      (s) => {
        this.sockets.delete(s.nsp.name);
        s.closed("server namespace disconnect");
      }
    );
    try {
      await nsp.admit(socket);
    } catch (err) {
      this.send({ type: PacketType.CONNECT_ERROR, nsp: packet.nsp, data: { message: (err as Error).message } });
      return;
    }
    if (!this.open) return;
    this.sockets.get(packet.nsp)?.closed("client namespace disconnect");
    this.sockets.set(packet.nsp, socket);
    this.send({ type: PacketType.CONNECT, nsp: packet.nsp, data: { sid: socket.id } });
    nsp.connect(socket);
  }
}
