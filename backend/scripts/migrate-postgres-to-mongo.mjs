/**
 * Copia los datos de la base PostgreSQL anterior (Render) a MongoDB Atlas.
 * Es idempotente: se puede correr varias veces (cada fila se guarda con su
 * mismo id; si ya existe, se reemplaza).
 *
 *   DATABASE_URL="postgresql://..." MONGODB_URI="mongodb+srv://..." npm run migrate:postgres
 *
 * Tambien se puede lanzar desde GitHub: Actions → "Migrar datos de PostgreSQL a MongoDB".
 */
import pg from "pg";
import { MongoClient } from "mongodb";

const { DATABASE_URL, MONGODB_URI, MONGODB_DB = "wordhive" } = process.env;
if (!DATABASE_URL || !MONGODB_URI) {
  console.error("Faltan DATABASE_URL (PostgreSQL de origen) y/o MONGODB_URI (Atlas de destino).");
  process.exit(1);
}

const asJson = (v) => (typeof v === "string" ? JSON.parse(v) : v);

/** tabla de PostgreSQL -> coleccion de MongoDB y como convertir cada fila. */
const TABLES = [
  ["users", "users", (r) => ({ _id: r.id, name: r.name, age: r.age, email: r.email, pinHash: r.pin_hash, avatarUrl: r.avatar_url, isOnline: false, isGuest: r.is_guest, createdAt: r.created_at, updatedAt: r.updated_at })],
  ["password_reset_tokens", "password_reset_tokens", (r) => ({ _id: r.id, userId: r.user_id, token: r.token, otpCode: r.otp_code, expiresAt: r.expires_at, usedAt: r.used_at, createdAt: r.created_at })],
  ["word_searches", "word_searches", (r) => ({ _id: r.id, title: r.title, description: r.description, category: r.category, difficulty: r.difficulty, language: r.language, grid: asJson(r.grid), words: asJson(r.words), gridSize: r.grid_size, creatorId: r.creator_id, playCount: r.play_count, isPublic: r.is_public, createdAt: r.created_at, updatedAt: r.updated_at })],
  ["categories", "categories", (r) => ({ _id: r.id, key: r.key, label: r.label, createdById: r.created_by_id, createdAt: r.created_at })],
  ["rooms", "rooms", (r) => ({ _id: r.id, code: r.code, wordSearchId: r.word_search_id, hostUserId: r.host_user_id, status: r.status, startedAt: r.started_at, endedAt: r.ended_at, createdAt: r.created_at })],
  ["room_players", "room_players", (r) => ({ _id: r.id, roomId: r.room_id, userId: r.user_id, wordsFound: asJson(r.words_found) ?? [], score: r.score, rank: r.rank, joinedAt: r.joined_at, finishedAt: r.finished_at })],
  ["friendships", "friendships", (r) => ({ _id: r.id, userAId: r.user_a_id, userBId: r.user_b_id, createdAt: r.created_at })],
  ["friend_requests", "friend_requests", (r) => ({ _id: r.id, senderId: r.sender_id, recipientId: r.recipient_id, status: r.status, createdAt: r.created_at, updatedAt: r.updated_at })],
  ["notifications", "notifications", (r) => ({ _id: r.id, recipientId: r.recipient_id, senderId: r.sender_id, type: r.type, payload: asJson(r.payload) ?? {}, isRead: r.is_read, createdAt: r.created_at })],
  ["push_devices", "push_devices", (r) => ({ _id: r.token, userId: r.user_id, platform: r.platform, createdAt: r.created_at, updatedAt: r.updated_at })],
  ["battle_matches", "battle_matches", (r) => ({ _id: r.id, code: r.code, terrain: r.terrain, cols: r.cols, rows: r.rows, winnerUserId: r.winner_user_id, endReason: r.end_reason, players: asJson(r.players) ?? [], finishedAt: r.finished_at })],
];

const pgClient = new pg.Client({ connectionString: DATABASE_URL, ssl: DATABASE_URL.includes("localhost") ? false : { rejectUnauthorized: false } });
const mongo = new MongoClient(MONGODB_URI);

try {
  await pgClient.connect();
  await mongo.connect();
  const db = mongo.db(MONGODB_DB);
  for (const [table, collection, convert] of TABLES) {
    const exists = await pgClient.query("SELECT to_regclass($1) AS t", [`public.${table}`]);
    if (!exists.rows[0].t) {
      console.log(`- ${table}: no existe en PostgreSQL, se omite`);
      continue;
    }
    const { rows } = await pgClient.query(`SELECT * FROM "${table}"`);
    if (rows.length > 0) {
      const ops = rows.map((row) => {
        const doc = convert(row);
        return { replaceOne: { filter: { _id: doc._id }, replacement: doc, upsert: true } };
      });
      for (let i = 0; i < ops.length; i += 500) await db.collection(collection).bulkWrite(ops.slice(i, i + 500), { ordered: false });
    }
    console.log(`✓ ${table} -> ${collection}: ${rows.length} filas`);
  }
  console.log("Migracion terminada.");
} catch (err) {
  console.error("La migracion fallo:", err.message);
  process.exitCode = 1;
} finally {
  await pgClient.end().catch(() => undefined);
  await mongo.close().catch(() => undefined);
}
