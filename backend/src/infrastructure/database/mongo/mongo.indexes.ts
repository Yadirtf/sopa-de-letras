import { Db, IndexDescription } from "mongodb";

/** Colecciones de WordHive (equivalen a las tablas que tenia PostgreSQL). */
export type CollectionName =
  | "users"
  | "password_reset_tokens"
  | "word_searches"
  | "categories"
  | "rooms"
  | "room_players"
  | "friendships"
  | "friend_requests"
  | "notifications"
  | "push_devices"
  | "battle_matches";

const INDEXES: Record<CollectionName, IndexDescription[]> = {
  users: [{ key: { email: 1 }, unique: true }, { key: { name: 1 } }],
  password_reset_tokens: [{ key: { userId: 1, createdAt: -1 } }, { key: { token: 1 }, unique: true }],
  word_searches: [
    { key: { isPublic: 1, playCount: -1, createdAt: -1 } },
    { key: { creatorId: 1, createdAt: -1 } },
    { key: { category: 1 } },
  ],
  categories: [{ key: { key: 1 }, unique: true }],
  rooms: [{ key: { code: 1 }, unique: true }, { key: { wordSearchId: 1, status: 1 } }],
  room_players: [{ key: { roomId: 1, userId: 1 }, unique: true }],
  friendships: [{ key: { userAId: 1, userBId: 1 }, unique: true }, { key: { userBId: 1 } }],
  friend_requests: [{ key: { senderId: 1, recipientId: 1 }, unique: true }, { key: { recipientId: 1, status: 1 } }],
  notifications: [{ key: { recipientId: 1, createdAt: -1 } }, { key: { recipientId: 1, isRead: 1 } }],
  push_devices: [{ key: { userId: 1 } }],
  battle_matches: [{ key: { winnerUserId: 1 } }],
};

/** createIndexes es idempotente: se puede llamar en cada arranque sin riesgo. */
export async function ensureIndexes(db: Db): Promise<void> {
  await Promise.all(
    Object.entries(INDEXES).map(([name, indexes]) => db.collection(name).createIndexes(indexes))
  );
}

/** Escapa un texto para usarlo dentro de una expresion regular (busquedas "contiene"). */
export function containsInsensitive(term: string): RegExp {
  return new RegExp(term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
}

/** true si el error es una violacion de indice unico (codigo 11000 de MongoDB). */
export function isDuplicateKey(err: unknown): boolean {
  return typeof err === "object" && err !== null && (err as { code?: number }).code === 11000;
}
