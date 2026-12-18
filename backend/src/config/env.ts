/**
 * Validacion y tipado de la configuracion usando Zod.
 * En Cloudflare los valores llegan como variables y secretos del Worker
 * (wrangler.jsonc y `wrangler secret put`), no como process.env.
 */

import { z } from "zod";

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "staging", "production"]).default("production"),
  // Cadena de conexion de MongoDB Atlas (mongodb+srv://usuario:clave@cluster/...).
  MONGODB_URI: z.string().min(1, "Falta MONGODB_URI (cadena de conexion de MongoDB Atlas)"),
  MONGODB_DB: z.string().default("wordhive"),
  JWT_SECRET: z.string().min(32, "JWT_SECRET debe tener al menos 32 caracteres"),
  JWT_ACCESS_EXPIRY: z.string().default("7d"),
  JWT_REFRESH_EXPIRY: z.string().default("30d"),
  SMTP_HOST: z.string().default(""),
  SMTP_PORT: z.coerce.number().default(587),
  SMTP_USER: z.string().default(""),
  SMTP_PASS: z.string().default(""),
  SMTP_FROM: z.string().default("noreply@wordhive.app"),
  // Donde vive la version web del juego (enlaces de invitacion, QR y avisos push).
  // Vacio = el mismo dominio del Worker + /jugar (se detecta en la primera peticion).
  PLAY_URL: z.string().default(""),
  // Cuenta de servicio de Firebase (JSON o base64). Sin ella no hay avisos push.
  FIREBASE_SERVICE_ACCOUNT: z.string().optional(),
});

export type Env = z.infer<typeof envSchema>;

/** Lee y valida la configuracion; lanza un error legible si falta algo obligatorio. */
export function loadEnv(source: Record<string, unknown>): Env {
  const plain = Object.fromEntries(Object.entries(source).filter(([, value]) => typeof value === "string"));
  const parsed = envSchema.safeParse(plain);
  if (!parsed.success) {
    const problems = Object.entries(parsed.error.flatten().fieldErrors).map(([key, errs]) => `${key}: ${errs?.join(", ")}`);
    throw new Error(`Configuracion invalida -> ${problems.join(" | ")}`);
  }
  return parsed.data;
}
