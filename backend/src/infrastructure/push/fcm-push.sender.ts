import { IPushSender, PushMessage, PushSendReport } from "../../domain/services/push-sender.interface";
import { GoogleAccessToken, ServiceAccount } from "./google-access-token";

/**
 * Canal Android que la app crea al arrancar (debe coincidir con el de Flutter).
 * Es "_v2" porque Android no deja subir la importancia de un canal ya creado:
 * el nuevo nace con importancia maxima (sonido + aviso flotante tipo WhatsApp).
 */
export const ANDROID_SOCIAL_CHANNEL = "wordhive_social_v2";

// Errores con los que FCM dice "este telefono ya no existe para ti".
const DEAD_TOKEN_CODES = ["UNREGISTERED", "registration token is not a valid FCM registration token"];

/**
 * Pagina de la web que abre el aviso al hacer clic en el navegador: la sala
 * de la invitacion, las solicitudes de amistad o la bandeja de avisos.
 */
export function webLinkFor(playUrl: string, data: Record<string, string>): string {
  const base = playUrl.replace(/\/+$/, "");
  if (data.type === "ROOM_INVITE" && data.roomCode) {
    const route = data.game === "battle" ? "batalla" : "room";
    return `${base}/${route}/${data.roomCode.toUpperCase()}`;
  }
  if (data.type === "FRIEND_REQUEST" || data.type === "FRIEND_ACCEPTED") return `${base}/friends`;
  return `${base}/notifications`;
}

export class FcmPushSender implements IPushSender {
  readonly enabled = true;

  constructor(
    private readonly projectId: string,
    private readonly accessToken: GoogleAccessToken,
    private readonly playUrl: string,
    private readonly fetcher: typeof fetch = fetch
  ) {}

  /** FCM HTTP v1 envia de a un telefono por llamada; las hacemos en paralelo. */
  async send(tokens: string[], message: PushMessage): Promise<PushSendReport> {
    const bearer = await this.accessToken.get();
    const results = await Promise.all(tokens.map((token) => this.sendOne(bearer, token, message)));
    return { invalidTokens: tokens.filter((_, idx) => results[idx] === "dead") };
  }

  private async sendOne(bearer: string, token: string, message: PushMessage): Promise<"ok" | "dead" | "error"> {
    const url = `https://fcm.googleapis.com/v1/projects/${this.projectId}/messages:send`;
    const response = await this.fetcher(url, {
      method: "POST",
      headers: { authorization: `Bearer ${bearer}`, "content-type": "application/json" },
      body: JSON.stringify({ message: this.buildMessage(token, message) }),
    }).catch(() => null);
    if (!response) return "error";
    if (response.ok) return "ok";
    const body = await response.text();
    return response.status === 404 || DEAD_TOKEN_CODES.some((code) => body.includes(code)) ? "dead" : "error";
  }

  private buildMessage(token: string, message: PushMessage) {
    return {
      token,
      notification: { title: message.title, body: message.body },
      data: message.data,
      android: {
        priority: "HIGH",
        ...(message.ttlMs ? { ttl: `${Math.round(message.ttlMs / 1000)}s` } : {}),
        collapse_key: message.tag,
        notification: {
          channel_id: ANDROID_SOCIAL_CHANNEL,
          tag: message.tag,
          // Como un mensaje de WhatsApp: sonido, vibracion, aviso flotante
          // y visible completo en la pantalla de bloqueo.
          notification_priority: "PRIORITY_MAX",
          visibility: "PUBLIC",
          default_sound: true,
          default_vibrate_timings: true,
          default_light_settings: true,
          notification_count: 1,
          icon: "ic_stat_wordhive",
          color: "#7C3AED",
          click_action: "FLUTTER_NOTIFICATION_CLICK",
        },
      },
      // Navegadores (version web): icono de la Abejita y clic que abre la pagina justa.
      webpush: {
        notification: { icon: `${this.playUrl}/icons/Icon-192.png`, tag: message.tag, renotify: true },
        fcm_options: { link: webLinkFor(this.playUrl, message.data) },
      },
    };
  }
}

/** Sin credenciales de Firebase el backend sigue funcionando, solo sin push. */
export class DisabledPushSender implements IPushSender {
  readonly enabled = false;
  async send(): Promise<PushSendReport> {
    return { invalidTokens: [] };
  }
}

/**
 * Lee la cuenta de servicio de FIREBASE_SERVICE_ACCOUNT (JSON tal cual o en
 * base64, lo que sea mas comodo de pegar como secreto).
 */
export function createPushSender(rawServiceAccount: string | undefined, playUrl: string): IPushSender {
  if (!rawServiceAccount?.trim()) {
    console.info("[Push] FIREBASE_SERVICE_ACCOUNT no definido: avisos push desactivados.");
    return new DisabledPushSender();
  }
  try {
    const raw = rawServiceAccount.trim();
    const json = raw.startsWith("{") ? raw : new TextDecoder().decode(Uint8Array.from(atob(raw), (c) => c.charCodeAt(0)));
    const account = JSON.parse(json) as ServiceAccount;
    if (!account.project_id || !account.client_email || !account.private_key) throw new Error("faltan campos");
    console.info(`[Push] FCM activo para el proyecto ${account.project_id}.`);
    return new FcmPushSender(account.project_id, new GoogleAccessToken(account), playUrl);
  } catch (err) {
    console.error("[Push] FIREBASE_SERVICE_ACCOUNT invalido, push desactivado:", (err as Error).message);
    return new DisabledPushSender();
  }
}
