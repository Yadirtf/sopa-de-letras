import { IPushDeviceRepository } from "../../../domain/repositories/push-device.repository.interface";
import { MongoConnection } from "../mongo/mongo.connection";
import { PushDeviceDoc } from "../mongo/mongo.documents";

/** Un token pertenece a un solo usuario: si otra cuenta lo registra, se reasigna. */
export class MongoPushDeviceRepository implements IPushDeviceRepository {
  constructor(private readonly mongo: MongoConnection) {}

  private devices() {
    return this.mongo.collection<PushDeviceDoc>("push_devices");
  }

  async upsert(userId: string, token: string, platform: string): Promise<void> {
    const now = new Date();
    await (await this.devices()).updateOne(
      { _id: token },
      { $set: { userId, platform, updatedAt: now }, $setOnInsert: { createdAt: now } },
      { upsert: true }
    );
  }

  async removeForUser(userId: string, token: string): Promise<void> {
    await (await this.devices()).deleteMany({ _id: token, userId });
  }

  async removeTokens(tokens: string[]): Promise<void> {
    if (tokens.length === 0) return;
    await (await this.devices()).deleteMany({ _id: { $in: tokens } });
  }

  async listTokens(userId: string): Promise<string[]> {
    const rows = await (await this.devices()).find({ userId }, { projection: { _id: 1 } }).toArray();
    return rows.map((r) => r._id);
  }
}
