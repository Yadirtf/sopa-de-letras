import { Env, loadEnv } from "../../config/env";
import { configureRoomLinks } from "../../application/common/room-links";
import { MongoConnection } from "../../infrastructure/database/mongo/mongo.connection";
import { mailStatus } from "../../infrastructure/mail/smtp-mail.service";
import { createPushSender } from "../../infrastructure/push/fcm-push.sender";
import { RealtimeServer } from "../../infrastructure/websocket/realtime/realtime.server";
import { HttpApp } from "../../presentation/http/server/http-app";
import { registerRoutes } from "../../presentation/http/routes";
import { DurableKeyValueStore } from "./durable-kv.store";

export interface BackendRuntime {
  env: Env;
  http: HttpApp;
  realtime: RealtimeServer;
  mongo: MongoConnection;
  pushEnabled: boolean;
}

/**
 * Arma el backend completo dentro del Durable Object: configuracion, MongoDB,
 * almacen clave/valor, rutas HTTP y servidor de tiempo real. Es el equivalente
 * del antiguo `app.ts` (bootstrap de Fastify + Socket.IO en Render).
 */
export async function createBackendRuntime(
  source: Record<string, unknown>,
  sql: SqlStorage,
  origin: string
): Promise<BackendRuntime> {
  const env = loadEnv(source);
  const playUrl = (env.PLAY_URL || `${origin}/jugar`).replace(/\/+$/, "");
  configureRoomLinks(playUrl);

  const mongo = new MongoConnection(env.MONGODB_URI, env.MONGODB_DB);
  const kv = new DurableKeyValueStore(sql);
  const pushSender = createPushSender(env.FIREBASE_SERVICE_ACCOUNT, playUrl);

  const http = new HttpApp();
  const routes = await registerRoutes(http, { mongo, kv, env, pushSender });
  const realtime = new RealtimeServer();
  routes.socketDispatcher.initialize(realtime);
  routes.attachGameSockets(realtime);

  // Conectamos a Atlas en segundo plano para que la primera peticion sea rapida.
  mongo.db().catch((err) => console.error("[MongoDB] No se pudo conectar:", (err as Error).message));
  return { env, http, realtime, mongo, pushEnabled: pushSender.enabled };
}

/** Estado para /health: dice si la base de datos y los avisos push estan listos. */
export async function healthReport(runtime: BackendRuntime): Promise<Record<string, unknown>> {
  let database = "ok";
  try {
    const db = await withTimeout(runtime.mongo.db(), 6000);
    await withTimeout(db.command({ ping: 1 }), 4000);
  } catch (err) {
    database = `error: ${(err as Error).message}`;
  }
  return {
    status: database === "ok" ? "ok" : "degraded",
    database,
    push: runtime.pushEnabled ? "activo" : "sin credenciales de Firebase",
    mail: {
      smtp: runtime.env.SMTP_HOST ? `${runtime.env.SMTP_HOST}:${runtime.env.SMTP_PORT}` : "sin configurar",
      ...mailStatus,
    },
    realtimeConnections: runtime.realtime.connectionCount,
    timestamp: new Date().toISOString(),
  };
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return Promise.race([
    promise,
    new Promise<T>((_, reject) => setTimeout(() => reject(new Error(`sin respuesta en ${ms} ms`)), ms)),
  ]);
}
