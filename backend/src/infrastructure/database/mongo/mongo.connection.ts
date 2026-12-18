import { Collection, Db, Document, MongoClient } from "mongodb";
import { CollectionName, ensureIndexes } from "./mongo.indexes";

/**
 * Conexion perezosa a MongoDB Atlas. En Cloudflare vive dentro del Durable
 * Object (una sola instancia para todo el backend): asi la conexion TCP/TLS se
 * reutiliza entre peticiones en lugar de abrirse en cada una.
 */
export class MongoConnection {
  private dbPromise: Promise<Db> | null = null;

  constructor(
    private readonly uri: string,
    private readonly dbName?: string
  ) {}

  db(): Promise<Db> {
    if (!this.dbPromise) {
      const client = new MongoClient(this.uri, {
        maxPoolSize: 3,
        minPoolSize: 0,
        maxIdleTimeMS: 20_000,
        serverSelectionTimeoutMS: 5_000,
        connectTimeoutMS: 10_000,
      });
      this.dbPromise = client
        .connect()
        .then(async (connected) => {
          const db = connected.db(this.dbName || undefined);
          await ensureIndexes(db);
          return db;
        })
        .catch((err) => {
          // Si Atlas no responde, el siguiente intento vuelve a conectar.
          this.dbPromise = null;
          throw err;
        });
    }
    return this.dbPromise;
  }

  async collection<T extends Document>(name: CollectionName): Promise<Collection<T>> {
    return (await this.db()).collection<T>(name);
  }
}
