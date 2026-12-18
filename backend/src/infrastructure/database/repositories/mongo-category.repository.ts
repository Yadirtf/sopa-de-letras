import { randomUUID } from "node:crypto";
import { CategoryRecord, ICategoryRepository } from "../../../domain/repositories/category.repository.interface";
import { categoryKey, categoryLabel } from "../../../domain/services/category-normalizer";
import { MongoConnection } from "../mongo/mongo.connection";
import { CategoryDoc, WordSearchDoc } from "../mongo/mongo.documents";
import { containsInsensitive } from "../mongo/mongo.indexes";

/**
 * Los temas viven en la coleccion `categories`, pero las sopas antiguas
 * guardaban el tema como texto libre. Por eso la busqueda tambien mira los
 * temas que ya usan las sopas publicas: ningun tema se queda fuera del buscador.
 */
export class MongoCategoryRepository implements ICategoryRepository {
  constructor(private readonly mongo: MongoConnection) {}

  private categories() {
    return this.mongo.collection<CategoryDoc>("categories");
  }

  async search(term: string, limit: number): Promise<CategoryRecord[]> {
    const [rows, usage] = await Promise.all([
      (await this.categories())
        .find(term ? { key: containsInsensitive(term) } : {})
        .sort({ createdAt: -1 })
        .limit(limit)
        .toArray(),
      this.usageByKey(),
    ]);

    const merged = new Map<string, CategoryRecord>();
    for (const row of rows) {
      merged.set(row.key, { key: row.key, label: row.label, usageCount: usage.get(row.key)?.count ?? 0 });
    }
    for (const [key, info] of usage) {
      if (!merged.has(key) && key.includes(term)) merged.set(key, { key, label: info.label, usageCount: info.count });
    }
    return [...merged.values()];
  }

  async findByKey(key: string): Promise<CategoryRecord | null> {
    const row = await (await this.categories()).findOne({ key });
    if (!row) return null;
    const sopas = await this.mongo.collection<WordSearchDoc>("word_searches");
    const usageCount = await sopas.countDocuments({ category: key, isPublic: true });
    return { key: row.key, label: row.label, usageCount };
  }

  async create(data: { key: string; label: string; createdById: string }): Promise<CategoryRecord> {
    // upsert: si dos personas crean el mismo tema a la vez, gana el primero.
    const row = await (await this.categories()).findOneAndUpdate(
      { key: data.key },
      { $setOnInsert: { _id: randomUUID(), ...data, createdAt: new Date() } },
      { upsert: true, returnDocument: "after" }
    );
    return { key: row?.key ?? data.key, label: row?.label ?? data.label, usageCount: 0 };
  }

  private async usageByKey(): Promise<Map<string, { label: string; count: number }>> {
    const sopas = await this.mongo.collection<WordSearchDoc>("word_searches");
    const groups = await sopas
      .aggregate<{ _id: string; count: number }>([
        { $match: { isPublic: true } },
        { $group: { _id: "$category", count: { $sum: 1 } } },
      ])
      .toArray();
    const usage = new Map<string, { label: string; count: number }>();
    for (const group of groups) {
      const key = categoryKey(group._id ?? "");
      if (!key) continue;
      const previous = usage.get(key);
      usage.set(key, { label: previous?.label ?? categoryLabel(group._id), count: (previous?.count ?? 0) + group.count });
    }
    return usage;
  }
}
