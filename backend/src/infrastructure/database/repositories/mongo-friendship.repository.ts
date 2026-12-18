import { FriendPair } from "../../../domain/value-objects/friend-pair.vo";
import {
  FriendRecord,
  IFriendshipRepository,
  PublicPlayerProfile,
  RelationStatus,
} from "../../../domain/repositories/friendship.repository.interface";
import { MongoConnection } from "../mongo/mongo.connection";
import { FriendRequestDoc, FriendshipDoc, PUBLIC_PROJECTION, UserDoc, toPublicPlayer } from "../mongo/mongo.documents";
import { containsInsensitive } from "../mongo/mongo.indexes";

export class MongoFriendshipRepository implements IFriendshipRepository {
  constructor(private readonly mongo: MongoConnection) {}

  private users() {
    return this.mongo.collection<UserDoc>("users");
  }

  private friendships() {
    return this.mongo.collection<FriendshipDoc>("friendships");
  }

  async searchPlayers(term: string, excludeUserId: string, limit: number): Promise<PublicPlayerProfile[]> {
    const rows = await (await this.users())
      .find(
        { name: containsInsensitive(term), isGuest: false, _id: { $ne: excludeUserId } },
        { projection: PUBLIC_PROJECTION }
      )
      .sort({ name: 1 })
      .limit(limit)
      .toArray();
    return rows.map(toPublicPlayer);
  }

  async findPublicProfile(userId: string): Promise<(PublicPlayerProfile & { isGuest: boolean }) | null> {
    const row = await (await this.users()).findOne({ _id: userId }, { projection: { ...PUBLIC_PROJECTION, isGuest: 1 } });
    return row ? { ...toPublicPlayer(row), isGuest: row.isGuest } : null;
  }

  async areFriends(pair: FriendPair): Promise<boolean> {
    const row = await (await this.friendships()).findOne({ userAId: pair.userAId, userBId: pair.userBId });
    return row !== null;
  }

  async deleteFriendship(pair: FriendPair): Promise<boolean> {
    const { deletedCount } = await (await this.friendships()).deleteMany({ userAId: pair.userAId, userBId: pair.userBId });
    return deletedCount > 0;
  }

  async listFriends(userId: string): Promise<FriendRecord[]> {
    const rows = await this.rowsOf(userId);
    const otherIds = rows.map((row) => this.other(row, userId));
    const users = await (await this.users()).find({ _id: { $in: otherIds } }, { projection: PUBLIC_PROJECTION }).toArray();
    const byId = new Map(users.map((u) => [u._id, u]));
    return rows.flatMap((row) => {
      const friend = byId.get(this.other(row, userId));
      return friend ? [{ ...toPublicPlayer(friend), friendsSince: row.createdAt }] : [];
    });
  }

  async listFriendIds(userId: string): Promise<string[]> {
    return (await this.rowsOf(userId)).map((row) => this.other(row, userId));
  }

  async getRelations(userId: string, otherIds: string[]): Promise<Map<string, RelationStatus>> {
    const relations = new Map<string, RelationStatus>();
    if (otherIds.length === 0) return relations;

    const requestsCol = await this.mongo.collection<FriendRequestDoc>("friend_requests");
    const [friendships, requests] = await Promise.all([
      (await this.friendships())
        .find({
          $or: [
            { userAId: userId, userBId: { $in: otherIds } },
            { userBId: userId, userAId: { $in: otherIds } },
          ],
        })
        .toArray(),
      requestsCol
        .find({
          status: "PENDING",
          $or: [
            { senderId: userId, recipientId: { $in: otherIds } },
            { recipientId: userId, senderId: { $in: otherIds } },
          ],
        })
        .toArray(),
    ]);

    for (const r of requests) {
      if (r.senderId === userId) relations.set(r.recipientId, "REQUEST_SENT");
      else relations.set(r.senderId, "REQUEST_RECEIVED");
    }
    // La amistad gana sobre cualquier solicitud residual.
    for (const f of friendships) relations.set(this.other(f, userId), "FRIENDS");
    return relations;
  }

  private async rowsOf(userId: string): Promise<FriendshipDoc[]> {
    return (await this.friendships()).find({ $or: [{ userAId: userId }, { userBId: userId }] }).toArray();
  }

  private other(row: FriendshipDoc, userId: string): string {
    return row.userAId === userId ? row.userBId : row.userAId;
  }
}
