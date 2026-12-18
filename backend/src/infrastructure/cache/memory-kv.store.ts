import { KeyValueStore } from "./key-value-store";

type Entry = { value: string; expiresAt: number | null };

/** Almacen en memoria con caducidad (para datos efimeros y para pruebas). */
export class MemoryKeyValueStore implements KeyValueStore {
  private readonly entries = new Map<string, Entry>();

  constructor(private readonly now: () => number = Date.now) {}

  async get(key: string): Promise<string | null> {
    return this.read(key)?.value ?? null;
  }

  async mget(...keys: string[]): Promise<Array<string | null>> {
    return keys.map((key) => this.read(key)?.value ?? null);
  }

  async set(key: string, value: string, mode?: "EX", ttlSeconds?: number, condition?: "NX"): Promise<"OK" | null> {
    if (condition === "NX" && this.read(key)) return null;
    const expiresAt = mode === "EX" && ttlSeconds ? this.now() + ttlSeconds * 1000 : null;
    this.entries.set(key, { value, expiresAt });
    return "OK";
  }

  async del(...keys: string[]): Promise<number> {
    return keys.filter((key) => this.read(key) && this.entries.delete(key)).length;
  }

  async incr(key: string): Promise<number> {
    const current = this.read(key);
    const next = (Number(current?.value) || 0) + 1;
    this.entries.set(key, { value: String(next), expiresAt: current?.expiresAt ?? null });
    return next;
  }

  async expire(key: string, ttlSeconds: number): Promise<number> {
    const current = this.read(key);
    if (!current) return 0;
    current.expiresAt = this.now() + ttlSeconds * 1000;
    return 1;
  }

  async keys(pattern: string): Promise<string[]> {
    const prefix = pattern.replace(/\*$/, "");
    return [...this.entries.keys()].filter((key) => key.startsWith(prefix) && this.read(key));
  }

  private read(key: string): Entry | undefined {
    const entry = this.entries.get(key);
    if (entry?.expiresAt !== null && entry !== undefined && entry.expiresAt <= this.now()) {
      this.entries.delete(key);
      return undefined;
    }
    return entry;
  }
}
