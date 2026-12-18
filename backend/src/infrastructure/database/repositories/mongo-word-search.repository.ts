import { Filter } from "mongodb";
import { WordSearch } from "../../../domain/entities/word-search.entity";
import {
  IWordSearchRepository,
  CatalogFilterOptions,
  CatalogResult,
} from "../../../domain/repositories/word-search.repository.interface";
import { mapWordSearchToDomain } from "../mappers/word-search.mapper";
import { MongoConnection } from "../mongo/mongo.connection";
import { RoomDoc, UserDoc, WordSearchDoc } from "../mongo/mongo.documents";
import { containsInsensitive } from "../mongo/mongo.indexes";
import { afterCursor, sortSpec } from "../mongo/mongo.pagination";

const CATALOG_SORT = [
  { field: "playCount", direction: -1 as const },
  { field: "createdAt", direction: -1 as const },
  { field: "_id", direction: -1 as const },
];

export class MongoWordSearchRepository implements IWordSearchRepository {
  constructor(private readonly mongo: MongoConnection) {}

  private sopas() {
    return this.mongo.collection<WordSearchDoc>("word_searches");
  }

  async findCatalog(options: CatalogFilterOptions): Promise<CatalogResult> {
    const where: Filter<WordSearchDoc> = { isPublic: true };
    if (options.category && options.category.toLowerCase() !== "todos") {
      where.category = new RegExp(`^${containsInsensitive(options.category).source}$`, "i");
    }
    if (options.difficulty) where.difficulty = options.difficulty;
    if (options.search) {
      const term = containsInsensitive(options.search);
      where.$or = [{ title: term }, { description: term }];
    }

    const col = await this.sopas();
    const cursorDoc = options.cursor ? await col.findOne({ _id: options.cursor }) : null;
    const pageFilter = { $and: [where, afterCursor<WordSearchDoc>(cursorDoc, CATALOG_SORT)] };
    const [rawItems, totalCount] = await Promise.all([
      col.find(pageFilter).sort(sortSpec(CATALOG_SORT)).limit(options.limit + 1).toArray(),
      col.countDocuments(where),
    ]);

    const hasNext = rawItems.length > options.limit;
    const pageItems = hasNext ? rawItems.slice(0, options.limit) : rawItems;
    const nextCursor = hasNext && pageItems.length > 0 ? pageItems[pageItems.length - 1]._id : null;
    return { items: await this.withCreators(pageItems), nextCursor, totalCount };
  }

  async findById(id: string): Promise<WordSearch | null> {
    const raw = await (await this.sopas()).findOne({ _id: id });
    return raw ? (await this.withCreators([raw]))[0] : null;
  }

  async findByCreatorId(creatorId: string): Promise<WordSearch[]> {
    const list = await (await this.sopas()).find({ creatorId }).sort({ createdAt: -1 }).toArray();
    return this.withCreators(list);
  }

  async save(ws: WordSearch): Promise<void> {
    await (await this.sopas()).insertOne({
      _id: ws.id,
      title: ws.title,
      description: ws.description ?? null,
      category: ws.category,
      difficulty: ws.difficulty,
      language: ws.language,
      gridSize: ws.gridSize,
      grid: ws.grid ?? [],
      words: ws.words ?? [],
      creatorId: ws.creatorId,
      playCount: ws.playCount,
      isPublic: ws.isPublic,
      createdAt: ws.createdAt,
      updatedAt: new Date(),
    });
  }

  async update(ws: WordSearch): Promise<void> {
    await (await this.sopas()).updateOne(
      { _id: ws.id },
      {
        $set: {
          title: ws.title,
          description: ws.description ?? null,
          category: ws.category,
          isPublic: ws.isPublic,
          updatedAt: ws.updatedAt ?? new Date(),
        },
      }
    );
  }

  async delete(id: string): Promise<void> {
    await (await this.sopas()).deleteOne({ _id: id });
  }

  async hasActiveRooms(wordSearchId: string): Promise<boolean> {
    const rooms = await this.mongo.collection<RoomDoc>("rooms");
    const active = await rooms.countDocuments({ wordSearchId, status: { $in: ["WAITING", "IN_PROGRESS"] } }, { limit: 1 });
    return active > 0;
  }

  async count(): Promise<number> {
    return (await this.sopas()).countDocuments({ isPublic: true });
  }

  /** Agrega el nombre del creador (lo que antes hacia `include: { creator }`). */
  private async withCreators(docs: WordSearchDoc[]): Promise<WordSearch[]> {
    const ids = [...new Set(docs.map((d) => d.creatorId))];
    const users = ids.length
      ? await (await this.mongo.collection<UserDoc>("users")).find({ _id: { $in: ids } }, { projection: { name: 1 } }).toArray()
      : [];
    const names = new Map(users.map((u) => [u._id, u.name]));
    return docs.map((d) => mapWordSearchToDomain({ ...d, id: d._id, creator: { name: names.get(d.creatorId) } }));
  }
}
