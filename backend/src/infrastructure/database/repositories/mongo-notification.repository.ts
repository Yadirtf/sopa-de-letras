import { Notification, NotificationPayload } from "../../../domain/entities/notification.entity";
import {
  INotificationRepository,
  NotificationPage,
} from "../../../domain/repositories/notification.repository.interface";
import { MongoConnection } from "../mongo/mongo.connection";
import { NotificationDoc } from "../mongo/mongo.documents";
import { afterCursor, sortSpec } from "../mongo/mongo.pagination";

const NEWEST_FIRST = [
  { field: "createdAt", direction: -1 as const },
  { field: "_id", direction: -1 as const },
];

export class MongoNotificationRepository implements INotificationRepository {
  constructor(private readonly mongo: MongoConnection) {}

  private notifications() {
    return this.mongo.collection<NotificationDoc>("notifications");
  }

  async create(notification: Notification): Promise<void> {
    await (await this.notifications()).insertOne({
      _id: notification.id,
      recipientId: notification.recipientId,
      senderId: notification.senderId,
      type: notification.type,
      payload: notification.payload as unknown as Record<string, unknown>,
      isRead: notification.isRead,
      createdAt: notification.createdAt,
    });
  }

  async findById(id: string): Promise<Notification | null> {
    const row = await (await this.notifications()).findOne({ _id: id });
    return row ? this.toDomain(row) : null;
  }

  async listForRecipient(recipientId: string, limit: number, cursor?: string): Promise<NotificationPage> {
    const col = await this.notifications();
    const cursorDoc = cursor ? await col.findOne({ _id: cursor, recipientId }) : null;
    // Pedimos uno de mas para saber si existe otra pagina sin un COUNT extra.
    const rows = await col
      .find({ $and: [{ recipientId }, afterCursor<NotificationDoc>(cursorDoc, NEWEST_FIRST)] })
      .sort(sortSpec(NEWEST_FIRST))
      .limit(limit + 1)
      .toArray();
    const hasMore = rows.length > limit;
    const pageRows = hasMore ? rows.slice(0, limit) : rows;
    return {
      items: pageRows.map((r) => this.toDomain(r)),
      nextCursor: hasMore ? pageRows[pageRows.length - 1]._id : null,
    };
  }

  async countUnread(recipientId: string): Promise<number> {
    return (await this.notifications()).countDocuments({ recipientId, isRead: false });
  }

  async markRead(id: string): Promise<void> {
    await (await this.notifications()).updateOne({ _id: id }, { $set: { isRead: true } });
  }

  async markAllRead(recipientId: string): Promise<number> {
    const { modifiedCount } = await (await this.notifications()).updateMany(
      { recipientId, isRead: false },
      { $set: { isRead: true } }
    );
    return modifiedCount;
  }

  private toDomain(row: NotificationDoc): Notification {
    return Notification.restore({
      id: row._id,
      recipientId: row.recipientId,
      senderId: row.senderId,
      type: row.type as Notification["type"],
      payload: (row.payload ?? {}) as unknown as NotificationPayload,
      isRead: row.isRead,
      createdAt: row.createdAt,
    });
  }
}
