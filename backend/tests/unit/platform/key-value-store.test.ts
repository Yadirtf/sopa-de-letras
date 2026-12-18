import { describe, it, expect } from "vitest";
import { MemoryKeyValueStore } from "../../../src/infrastructure/cache/memory-kv.store";
import { afterCursor } from "../../../src/infrastructure/database/mongo/mongo.pagination";

describe("MemoryKeyValueStore (subconjunto de Redis)", () => {
  it("EX caduca, NX no pisa, incr/expire y keys por prefijo", async () => {
    let now = 1_000;
    const kv = new MemoryKeyValueStore(() => now);
    expect(await kv.set("session:1", "tok", "EX", 10)).toBe("OK");
    expect(await kv.set("session:1", "otro", "EX", 10, "NX")).toBeNull();
    expect(await kv.mget("session:1", "nada")).toEqual(["tok", null]);
    expect(await kv.incr("intentos")).toBe(1);
    expect(await kv.incr("intentos")).toBe(2);
    await kv.expire("intentos", 5);
    await kv.set("cache:catalog:a", "1");
    expect(await kv.keys("cache:catalog:*")).toEqual(["cache:catalog:a"]);
    now += 11_000;
    expect(await kv.get("session:1")).toBeNull();
    expect(await kv.get("intentos")).toBeNull();
    expect(await kv.del("cache:catalog:a", "nada")).toBe(1);
  });
});

describe("Paginacion por cursor en MongoDB", () => {
  it("genera el filtro 'despues de' para un orden compuesto", () => {
    const cursor = { playCount: 3, createdAt: 10, _id: "c" };
    const filter = afterCursor(cursor, [
      { field: "playCount", direction: -1 },
      { field: "createdAt", direction: -1 },
      { field: "_id", direction: -1 },
    ]);
    expect(filter).toEqual({
      $or: [
        { playCount: { $lt: 3 } },
        { playCount: 3, createdAt: { $lt: 10 } },
        { playCount: 3, createdAt: 10, _id: { $lt: "c" } },
      ],
    });
    expect(afterCursor(null, [])).toEqual({});
  });
});
