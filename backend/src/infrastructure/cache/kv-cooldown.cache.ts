import { KeyValueStore } from "./key-value-store";
import { ICooldownStore } from "../../domain/services/cooldown.service.interface";

/** SET NX EX en el almacen KV, con respaldo en memoria si no responde. */
export class KvCooldownCache implements ICooldownStore {
  private readonly memory = new Map<string, number>();

  constructor(private readonly kv: KeyValueStore) {}

  async tryAcquire(key: string, ttlSeconds: number): Promise<boolean> {
    try {
      const result = await this.kv.set(key, "1", "EX", ttlSeconds, "NX");
      return result === "OK";
    } catch {
      const now = Date.now();
      const until = this.memory.get(key);
      if (until && until > now) return false;
      this.memory.set(key, now + ttlSeconds * 1000);
      return true;
    }
  }
}
