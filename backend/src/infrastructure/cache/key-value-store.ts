/**
 * Almacen clave/valor con el subconjunto de comandos estilo Redis que usan
 * las caches (sesiones, salas, presencia, batallas...). En Cloudflare lo
 * implementa el almacenamiento SQLite del Durable Object; en pruebas, un mapa.
 */
export interface KeyValueStore {
  get(key: string): Promise<string | null>;
  mget(...keys: string[]): Promise<Array<string | null>>;
  /** `set(k, v, "EX", segundos)`; con "NX" solo escribe si la clave no existe y devuelve null si ya existia. */
  set(key: string, value: string, mode?: "EX", ttlSeconds?: number, condition?: "NX"): Promise<"OK" | null>;
  del(...keys: string[]): Promise<number>;
  incr(key: string): Promise<number>;
  expire(key: string, ttlSeconds: number): Promise<number>;
  /** Solo admite patrones con `*` al final (p. ej. "cache:catalog:*"). */
  keys(pattern: string): Promise<string[]>;
}
