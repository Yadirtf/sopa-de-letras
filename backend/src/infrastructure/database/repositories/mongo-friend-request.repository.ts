import { randomUUID } from "node:crypto";
import { FriendRequest } from "../../../domain/entities/friend-request.entity";
import {
  FriendRequestView,
  IFriendRequestRepository,
} from "../../../domain/repositories/friend-request.repository.interface";
import { MongoConnection } from "../mongo/mongo.connection";
import { FriendRequestDoc, FriendshipDoc, PUBLIC_PROJECTION, UserDoc, toPublicPlayer } from "../mongo/mongo.documents";

const restore = (raw: FriendRequestDoc) => FriendRequest.restore({ ...raw, id: raw._id });

export class MongoFriendRequestRepository implements IFriendRequestRepository {
  constructor(private readonly mongo: MongoConnection) {}

  private requests() {
    return this.mongo.collection<FriendRequestDoc>("friend_requests");
  }

  async findById(id: string): Promise<FriendRequest | null> {
    const raw = await (await this.requests()).findOne({ _id: id });
    return raw ? restore(raw) : null;
  }

  async findBetween(senderId: string, recipientId: string): Promise<FriendRequest | null> {
    const raw = await (await this.requests()).findOne({ senderId, recipientId });
    return raw ? restore(raw) : null;
  }

  async save(request: FriendRequest): Promise<void> {
    const now = new Date();
    await (await this.requests()).updateOne(
      { _id: request.id },
      {
        $set: { status: request.status, updatedAt: now },
        $setOnInsert: { senderId: request.senderId, recipientId: request.recipientId, createdAt: now },
      },
      { upsert: true }
    );
  }

  async delete(id: string): Promise<void> {
    await (await this.requests()).deleteMany({ _id: id });
  }

  async deleteAllBetween(userAId: string, userBId: string): Promise<void> {
    await (await this.requests()).deleteMany({
      $or: [
        { senderId: userAId, recipientId: userBId },
        { senderId: userBId, recipientId: userAId },
      ],
    });
  }

  async acceptAndBefriend(request: FriendRequest): Promise<void> {
    const { userAId, userBId } = request.pair;
    await (await this.requests()).updateOne({ _id: request.id }, { $set: { status: "ACCEPTED", updatedAt: new Date() } });
    await (await this.mongo.collection<FriendshipDoc>("friendships")).updateOne(
      { userAId, userBId },
      { $setOnInsert: { _id: randomUUID(), userAId, userBId, createdAt: new Date() } },
      { upsert: true }
    );
  }

  async listIncoming(userId: string): Promise<FriendRequestView[]> {
    return this.listPending({ recipientId: userId }, "senderId");
  }

  async listOutgoing(userId: string): Promise<FriendRequestView[]> {
    return this.listPending({ senderId: userId }, "recipientId");
  }

  private async listPending(
    filter: Partial<FriendRequestDoc>,
    otherField: "senderId" | "recipientId"
  ): Promise<FriendRequestView[]> {
    const rows = await (await this.requests()).find({ ...filter, status: "PENDING" }).sort({ updatedAt: -1 }).toArray();
    const users = await (await this.mongo.collection<UserDoc>("users"))
      .find({ _id: { $in: rows.map((r) => r[otherField]) } }, { projection: PUBLIC_PROJECTION })
      .toArray();
    const byId = new Map(users.map((u) => [u._id, u]));
    return rows.flatMap((r) => {
      const player = byId.get(r[otherField]);
      return player ? [{ id: r._id, createdAt: r.updatedAt, player: toPublicPlayer(player) }] : [];
    });
  }
}
