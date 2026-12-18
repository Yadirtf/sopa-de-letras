import { randomUUID } from "node:crypto";
import { RoomEntity, RoomStatus } from "../../../domain/entities/room.entity";
import { IRoomRepository, SavePlayerResultInput } from "../../../domain/repositories/room.repository.interface";
import { MongoConnection } from "../mongo/mongo.connection";
import { RoomDoc, RoomPlayerDoc, UserDoc } from "../mongo/mongo.documents";

/** COUNTDOWN solo existe en memoria; en la base de datos la sala sigue "esperando". */
const storedStatus = (status: RoomStatus): RoomDoc["status"] =>
  (status === "COUNTDOWN" ? "WAITING" : status) as RoomDoc["status"];

export class MongoRoomRepository implements IRoomRepository {
  constructor(private readonly mongo: MongoConnection) {}

  private rooms() {
    return this.mongo.collection<RoomDoc>("rooms");
  }

  private players() {
    return this.mongo.collection<RoomPlayerDoc>("room_players");
  }

  async create(room: RoomEntity): Promise<RoomEntity> {
    await (await this.rooms()).insertOne({
      _id: room.id,
      code: room.code,
      wordSearchId: room.wordSearchId,
      hostUserId: room.hostUserId,
      status: storedStatus(room.status),
      startedAt: null,
      endedAt: null,
      createdAt: room.createdAt,
    });
    // El anfitrion es el primer participante.
    await this.addParticipant(room.id, room.hostUserId);
    return room;
  }

  async findById(id: string): Promise<RoomEntity | null> {
    const raw = await (await this.rooms()).findOne({ _id: id });
    return raw ? this.mapToEntity(raw) : null;
  }

  async findByCode(code: string): Promise<RoomEntity | null> {
    const raw = await (await this.rooms()).findOne({ code: code.toUpperCase() });
    return raw ? this.mapToEntity(raw) : null;
  }

  async updateStatus(id: string, status: RoomStatus, startedAt?: Date, endedAt?: Date): Promise<void> {
    await (await this.rooms()).updateOne(
      { _id: id },
      { $set: { status: storedStatus(status), ...(startedAt && { startedAt }), ...(endedAt && { endedAt }) } }
    );
  }

  async addParticipant(roomId: string, userId: string): Promise<void> {
    await (await this.players()).updateOne(
      { roomId, userId },
      {
        $setOnInsert: {
          _id: randomUUID(),
          roomId,
          userId,
          wordsFound: [],
          score: 0,
          rank: null,
          joinedAt: new Date(),
          finishedAt: null,
        },
      },
      { upsert: true }
    );
  }

  async saveMatchResults(roomId: string, results: SavePlayerResultInput[]): Promise<void> {
    if (results.length === 0) return;
    const finishedAt = new Date();
    await (await this.players()).bulkWrite(
      results.map((r) => ({
        updateOne: {
          filter: { roomId, userId: r.userId },
          update: {
            $set: { score: r.score, rank: r.rank, wordsFound: r.wordsFound, finishedAt },
            $setOnInsert: { _id: randomUUID(), roomId, userId: r.userId, joinedAt: finishedAt },
          },
          upsert: true,
        },
      }))
    );
  }

  private async mapToEntity(raw: RoomDoc): Promise<RoomEntity> {
    const players = await (await this.players()).find({ roomId: raw._id }).toArray();
    const users = await (await this.mongo.collection<UserDoc>("users"))
      .find({ _id: { $in: players.map((p) => p.userId) } }, { projection: { name: 1, avatarUrl: 1 } })
      .toArray();
    const byId = new Map(users.map((u) => [u._id, u]));
    return RoomEntity.create({
      id: raw._id,
      code: raw.code,
      wordSearchId: raw.wordSearchId,
      hostUserId: raw.hostUserId,
      status: raw.status as RoomStatus,
      maxPlayers: 8,
      timeLimitSeconds: 180,
      isPrivate: false,
      players: players.map((p) => ({
        userId: p.userId,
        username: byId.get(p.userId)?.name || "Jugador",
        avatarUrl: byId.get(p.userId)?.avatarUrl ?? undefined,
        isHost: p.userId === raw.hostUserId,
        isReady: false,
        score: p.score || 0,
        wordsFound: Array.isArray(p.wordsFound) ? p.wordsFound : [],
        colorHex: "#7C3AED",
        rank: p.rank ?? undefined,
      })),
      startedAt: raw.startedAt ?? undefined,
      endedAt: raw.endedAt ?? undefined,
      createdAt: raw.createdAt,
    });
  }
}
