import { KeyValueStore } from "../../infrastructure/cache/key-value-store";
import { MemoryKeyValueStore } from "../../infrastructure/cache/memory-kv.store";

/**
 * Datos que solo importan mientras hay gente conectada: viven en memoria.
 * Asi no gastamos las escrituras diarias del plan gratuito en latidos de presencia.
 */
const VOLATILE_PREFIXES = ["presence:", "cooldown:", "cache:", "invite:"];

type Row = { value: string; expires_at: number | null };

/**
 * Reemplazo de Redis sobre el SQLite del Durable Object. Sesiones, codigos
 * OTP, salas y batallas sobreviven a reinicios; lo efimero va en memoria.
 */
export class DurableKeyValueStore implements KeyValueStore {
  private readonly memory = new MemoryKeyValueStore();

  constructor(private readonly sql: SqlStorage) {
    sql.exec("CREATE TABLE IF NOT EXISTS kv (key TEXT PRIMARY KEY, value TEXT NOT NULL, expires_at INTEGER)");
    sql.exec("DELETE FROM kv WHERE expires_at IS NOT NULL AND expires_at <= ?", Date.now());
  }

  async get(key: string): Promise<string | null> {
    if (this.isVolatile(key)) return this.memory.get(key);
    return this.read(key)?.value ?? null;
  }

  async mget(...keys: string[]): Promise<Array<string | null>> {
    return Promise.all(keys.map((key) => this.get(key)));
  }

  async set(key: string, value: string, mode?: "EX", ttlSeconds?: number, condition?: "NX"): Promise<"OK" | null> {
    if (this.isVolatile(key)) return this.memory.set(key, value, mode, ttlSeconds, condition);
    if (condition === "NX" && this.read(key)) return null;
    const expiresAt = mode === "EX" && ttlSeconds ? Date.now() + ttlSeconds * 1000 : null;
    this.sql.exec(
      "INSERT INTO kv (key, value, expires_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, expires_at = excluded.expires_at",
      key,
      value,
      expiresAt
    );
    return "OK";
  }

  async del(...keys: string[]): Promise<number> {
    let removed = 0;
    for (const key of keys) {
      if (this.isVolatile(key)) removed += await this.memory.del(key);
      else if (this.read(key)) {
        this.sql.exec("DELETE FROM kv WHERE key = ?", key);
        removed += 1;
      }
    }
    return removed;
  }

  async incr(key: string): Promise<number> {
    if (this.isVolatile(key)) return this.memory.incr(key);
    const current = this.read(key);
    const next = (Number(current?.value) || 0) + 1;
    await this.set(key, String(next));
    if (current?.expires_at) this.sql.exec("UPDATE kv SET expires_at = ? WHERE key = ?", current.expires_at, key);
    return next;
  }

  async expire(key: string, ttlSeconds: number): Promise<number> {
    if (this.isVolatile(key)) return this.memory.expire(key, ttlSeconds);
    if (!this.read(key)) return 0;
    this.sql.exec("UPDATE kv SET expires_at = ? WHERE key = ?", Date.now() + ttlSeconds * 1000, key);
    return 1;
  }

  async keys(pattern: string): Promise<string[]> {
    const prefix = pattern.replace(/\*$/, "");
    if (this.isVolatile(prefix)) return this.memory.keys(pattern);
    const rows = this.sql
      .exec<{ key: string }>("SELECT key FROM kv WHERE substr(key, 1, ?) = ? AND (expires_at IS NULL OR expires_at > ?)", prefix.length, prefix, Date.now())
      .toArray();
    return rows.map((row) => row.key);
  }

  private isVolatile(key: string): boolean {
    return VOLATILE_PREFIXES.some((prefix) => key.startsWith(prefix));
  }

  private read(key: string): Row | null {
    const row = this.sql.exec<Row>("SELECT value, expires_at FROM kv WHERE key = ?", key).toArray()[0];
    if (!row) return null;
    if (row.expires_at !== null && row.expires_at <= Date.now()) {
      this.sql.exec("DELETE FROM kv WHERE key = ?", key);
      return null;
    }
    return row;
  }
}
