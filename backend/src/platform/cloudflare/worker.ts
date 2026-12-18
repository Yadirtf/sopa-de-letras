import { decorate, preflight } from "./http-edge";
import { HUB_INSTANCE, isBackendPath, WorkerEnv } from "./worker.env";

export { WordHiveHub } from "./wordhive-hub.durable-object";

/**
 * Punto de entrada en Cloudflare Workers.
 *   /api/*, /socket.io/*, /health  -> Durable Object WordHiveHub (backend)
 *   /jugar/...                     -> juego Flutter web (si la ruta no es un archivo, su index.html)
 *   resto                          -> landing (si la ruta no es un archivo, su index.html)
 * Los archivos que existen los sirve Cloudflare directamente sin pasar por aqui.
 */
export default {
  async fetch(request: Request, env: WorkerEnv): Promise<Response> {
    const url = new URL(request.url);

    if (isBackendPath(url.pathname)) {
      if (request.method === "OPTIONS") return preflight(request);
      const hub = env.HUB.get(env.HUB.idFromName(HUB_INSTANCE));
      return decorate(request, await hub.fetch(request));
    }

    if (url.pathname === "/jugar") return Response.redirect(new URL("/jugar/", url).toString(), 301);
    // Enlaces dentro del juego (/jugar/room/ABC123) o de la landing: los resuelve la app en el navegador.
    const entry = url.pathname.startsWith("/jugar/") ? "/jugar/" : "/";
    return env.ASSETS.fetch(new Request(new URL(entry, url), { method: "GET", headers: request.headers }));
  },
} satisfies ExportedHandler<WorkerEnv>;
