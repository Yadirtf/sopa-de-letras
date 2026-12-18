import { EngineConnection, RealtimeTransport } from "./engine.connection";
import { RealtimeNamespace } from "./realtime.namespace";

export { RealtimeNamespace as Namespace } from "./realtime.namespace";
export { RealtimeSocket as Socket } from "./realtime.socket";

/**
 * Servidor de tiempo real compatible con los clientes de Socket.IO v4.
 * Sustituye a la libreria `socket.io` (que necesita un servidor HTTP de Node)
 * y vive dentro del Durable Object de Cloudflare, que recibe los WebSockets.
 * Expone la misma API que usaban los handlers: `on("connection")`, `of`,
 * `use`, `to(...).emit`, `in(...).fetchSockets`.
 */
export class RealtimeServer extends RealtimeNamespace {
  private readonly namespaces = new Map<string, RealtimeNamespace>();
  private readonly connections = new Map<string, EngineConnection>();

  constructor() {
    super("/");
    this.namespaces.set("/", this);
  }

  of(name: string): RealtimeNamespace {
    const key = name.startsWith("/") ? name : `/${name}`;
    if (!this.namespaces.has(key)) this.namespaces.set(key, new RealtimeNamespace(key));
    return this.namespaces.get(key)!;
  }

  namespace(name: string): RealtimeNamespace | undefined {
    return this.namespaces.get(name);
  }

  /** Nuevo WebSocket aceptado: devuelve la conexion para pasarle sus mensajes y su cierre. */
  accept(transport: RealtimeTransport, query: Record<string, string> = {}): EngineConnection {
    const connection = new EngineConnection(crypto.randomUUID(), this, transport, query);
    this.connections.set(connection.sid, connection);
    return connection;
  }

  dropConnection(sid: string): void {
    this.connections.delete(sid);
  }

  get connectionCount(): number {
    return this.connections.size;
  }
}

export { RealtimeServer as Server };
