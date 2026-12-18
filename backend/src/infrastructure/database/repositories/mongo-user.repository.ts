import { randomUUID } from "node:crypto";
import { User } from "../../../domain/entities/user.entity";
import { Email } from "../../../domain/value-objects/email.vo";
import { Username } from "../../../domain/value-objects/username.vo";
import { IUserRepository } from "../../../domain/repositories/user.repository.interface";
import { MongoConnection } from "../mongo/mongo.connection";
import { PasswordResetDoc, UserDoc } from "../mongo/mongo.documents";

export class MongoUserRepository implements IUserRepository {
  constructor(private readonly mongo: MongoConnection) {}

  private users() {
    return this.mongo.collection<UserDoc>("users");
  }

  private resets() {
    return this.mongo.collection<PasswordResetDoc>("password_reset_tokens");
  }

  async findById(id: string): Promise<User | null> {
    const raw = await (await this.users()).findOne({ _id: id });
    return raw ? this.mapToDomain(raw) : null;
  }

  async findByEmail(email: Email): Promise<User | null> {
    const raw = await (await this.users()).findOne({ email: email.value });
    return raw ? this.mapToDomain(raw) : null;
  }

  async save(user: User): Promise<void> {
    const now = new Date();
    await (await this.users()).insertOne({
      _id: user.id,
      name: user.name.value,
      age: user.age,
      email: user.email.value,
      pinHash: user.pinHash,
      avatarUrl: user.avatarUrl ?? null,
      isOnline: user.isOnline,
      isGuest: user.isGuest,
      createdAt: user.createdAt ?? now,
      updatedAt: now,
    });
  }

  async update(user: User): Promise<void> {
    await (await this.users()).updateOne(
      { _id: user.id },
      {
        $set: {
          name: user.name.value,
          email: user.email.value,
          pinHash: user.pinHash,
          avatarUrl: user.avatarUrl ?? null,
          isOnline: user.isOnline,
          isGuest: user.isGuest,
          updatedAt: new Date(),
        },
      }
    );
  }

  async delete(id: string): Promise<void> {
    await (await this.users()).deleteOne({ _id: id });
    await (await this.resets()).deleteMany({ userId: id });
  }

  async createPasswordReset(userId: string, token: string, otpCode: string, expiresAt: Date): Promise<void> {
    await (await this.resets()).insertOne({
      _id: randomUUID(),
      userId,
      token,
      otpCode,
      expiresAt,
      usedAt: null,
      createdAt: new Date(),
    });
  }

  async findPasswordResetByOtp(email: Email, otpCode: string): Promise<{ userId: string; expiresAt: Date } | null> {
    const user = await (await this.users()).findOne({ email: email.value }, { projection: { _id: 1 } });
    if (!user) return null;
    const reset = await (await this.resets()).findOne(
      { userId: user._id, otpCode, usedAt: null },
      { sort: { createdAt: -1 } }
    );
    return reset ? { userId: reset.userId, expiresAt: reset.expiresAt } : null;
  }

  async invalidatePasswordResets(userId: string): Promise<void> {
    await (await this.resets()).updateMany({ userId, usedAt: null }, { $set: { usedAt: new Date() } });
  }

  private mapToDomain(raw: UserDoc): User {
    return new User({
      id: raw._id,
      name: Username.create(raw.name),
      age: raw.age,
      email: Email.create(raw.email),
      pinHash: raw.pinHash,
      avatarUrl: raw.avatarUrl ?? null,
      isOnline: raw.isOnline,
      isGuest: raw.isGuest,
      createdAt: raw.createdAt,
      updatedAt: raw.updatedAt,
    });
  }
}
