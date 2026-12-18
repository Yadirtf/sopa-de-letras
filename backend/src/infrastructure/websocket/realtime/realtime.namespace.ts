import { RealtimeSocket } from "./realtime.socket";

type Middleware = (socket: RealtimeSocket, next: (err?: Error) => void) => void;
type ConnectionListener = (socket: RealtimeSocket) => void;

/** Destinatarios de un `to(...)`: emite a todos los sockets de esas salas, sin repetir. */
export class BroadcastOperator {
  constructor(private readonly targets: () => RealtimeSocket[]) {}

  emit(event: string, ...args: unknown[]): boolean {
    for (const socket of this.targets()) socket.emit(event, ...args);
    return true;
  }

  async fetchSockets(): Promise<RealtimeSocket[]> {
    return this.targets();
  }
}

/** Espacio de sockets (`/` para la sopa y lo social, `/battle` para la batalla). */
export class RealtimeNamespace {
  readonly sockets = new Map<string, RealtimeSocket>();
  private readonly roomMembers = new Map<string, Set<RealtimeSocket>>();
  private readonly middlewares: Middleware[] = [];
  private readonly connectionListeners: ConnectionListener[] = [];

  constructor(readonly name: string) {}

  use(middleware: Middleware): this {
    this.middlewares.push(middleware);
    return this;
  }

  on(event: "connection" | "connect", listener: ConnectionListener): this {
    this.connectionListeners.push(listener);
    return this;
  }

  to(room: string | string[]): BroadcastOperator {
    const rooms = Array.isArray(room) ? room : [room];
    return new BroadcastOperator(() => {
      const unique = new Set<RealtimeSocket>();
      for (const name of rooms) for (const socket of this.roomMembers.get(name) ?? []) unique.add(socket);
      return [...unique];
    });
  }

  in(room: string | string[]): BroadcastOperator {
    return this.to(room);
  }

  emit(event: string, ...args: unknown[]): boolean {
    for (const socket of this.sockets.values()) socket.emit(event, ...args);
    return true;
  }

  /** Corre los middlewares (`use`) en orden; el primer error rechaza la conexion. */
  async admit(socket: RealtimeSocket): Promise<void> {
    for (const middleware of this.middlewares) {
      await new Promise<void>((resolve, reject) => middleware(socket, (err) => (err ? reject(err) : resolve())));
    }
  }

  connect(socket: RealtimeSocket): void {
    socket.connected = true;
    this.sockets.set(socket.id, socket);
    this.addToRoom(socket, socket.id);
    for (const listener of this.connectionListeners) listener(socket);
  }

  addToRoom(socket: RealtimeSocket, room: string): void {
    if (!this.roomMembers.has(room)) this.roomMembers.set(room, new Set());
    this.roomMembers.get(room)!.add(socket);
    socket.rooms.add(room);
  }

  removeFromRoom(socket: RealtimeSocket, room: string): void {
    const members = this.roomMembers.get(room);
    members?.delete(socket);
    if (members && members.size === 0) this.roomMembers.delete(room);
    socket.rooms.delete(room);
  }

  forget(socket: RealtimeSocket): void {
    for (const room of [...socket.rooms]) this.removeFromRoom(socket, room);
    this.sockets.delete(socket.id);
  }
}
