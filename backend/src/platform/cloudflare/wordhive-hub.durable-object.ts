import { DurableObject } from "cloudflare:workers";
import { BackendRuntime, createBackendRuntime, healthReport } from "./backend.runtime";
import { WorkerEnv } from "./worker.env";
import { jsonResponse } from "./http-edge";

/**
 * Durable Object que corre TODO el backend de WordHive: API REST, sockets en
 * tiempo real (sopa, presencia y batalla) y el estado de salas y sesiones en
 * su SQLite. Hay una sola instancia, asi que todos los jugadores comparten
 * memoria igual que en el servidor de Node de antes.
 */
export class WordHiveHub extends DurableObject<WorkerEnv> {
  private runtime: Promise<BackendRuntime> | null = null;

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    let runtime: BackendRuntime;
    try {
      runtime = await this.boot(url.origin);
    } catch (err) {
      console.error("[WordHive] Arranque fallido:", err);
      return jsonResponse(503, { status: "error", message: (err as Error).message });
    }

    if (url.pathname === "/health") return jsonResponse(200, await healthReport(runtime));
    if (url.pathname.startsWith("/socket.io")) return this.acceptSocket(request, url, runtime);
    return runtime.http.handle(request);
  }

  private boot(origin: string): Promise<BackendRuntime> {
    this.runtime ??= createBackendRuntime(this.env, this.ctx.storage.sql, origin).catch((err) => {
      this.runtime = null;
      throw err;
    });
    return this.runtime;
  }

  /** Solo WebSocket: los clientes ya piden `transports: ['websocket', ...]` primero. */
  private acceptSocket(request: Request, url: URL, runtime: BackendRuntime): Response {
    if (request.headers.get("upgrade")?.toLowerCase() !== "websocket") {
      return jsonResponse(400, { code: 3, message: "Bad request: solo se admite WebSocket" });
    }
    const [client, server] = Object.values(new WebSocketPair());
    server.accept();
    const connection = runtime.realtime.accept(
      {
        send: (text) => {
          try {
            server.send(text);
          } catch {
            /* el socket ya se cerro */
          }
        },
        close: (code, reason) => server.close(code, reason),
      },
      Object.fromEntries(url.searchParams)
    );
    server.addEventListener("message", (event) => {
      if (typeof event.data === "string") connection.onMessage(event.data);
    });
    server.addEventListener("close", () => connection.onClose());
    server.addEventListener("error", () => connection.onClose("transport error"));
    return new Response(null, { status: 101, webSocket: client });
  }
}
