/** Enlaces (bindings), variables y secretos que Cloudflare entrega al Worker. */
export interface WorkerEnv {
  /** Archivos estaticos: la landing (/) y el juego Flutter web (/jugar/). */
  ASSETS: Fetcher;
  /** El Durable Object que corre todo el backend (API + tiempo real). */
  HUB: DurableObjectNamespace;
  [key: string]: unknown;
}

/** Nombre fijo: una sola instancia guarda las salas y los sockets de todos. */
export const HUB_INSTANCE = "wordhive-main";

/** Rutas que atiende el backend; el resto son archivos de la web. */
export function isBackendPath(pathname: string): boolean {
  return pathname.startsWith("/api/") || pathname === "/api" || pathname.startsWith("/socket.io") || pathname === "/health";
}
