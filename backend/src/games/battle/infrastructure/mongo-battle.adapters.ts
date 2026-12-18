import { randomUUID } from "node:crypto";
import { MongoConnection } from "../../../infrastructure/database/mongo/mongo.connection";
import { BattleMatchDoc, UserDoc } from "../../../infrastructure/database/mongo/mongo.documents";
import { BattleMatch } from "../domain/battle-match.types";
import { BattleResultRecorder, BattleScheduler } from "../application/battle-ports";
import { BattleUser } from "../application/battle-factory";

/** Guarda en MongoDB como termino cada batalla (la Abejita no es usuario: va solo en la lista). */
export class MongoBattleResultRecorder implements BattleResultRecorder {
  constructor(private readonly mongo: MongoConnection) {}

  async record(match: BattleMatch): Promise<void> {
    const matches = await this.mongo.collection<BattleMatchDoc>("battle_matches");
    await matches.insertOne({
      _id: randomUUID(),
      code: match.code,
      terrain: match.config.terrain,
      cols: match.config.cols,
      rows: match.config.rows,
      winnerUserId: match.winnerUserId ?? null,
      endReason: match.endReason ?? "SURRENDER",
      players: match.players.map((p) => ({
        userId: p.userId,
        username: p.username,
        isBot: p.isBot,
        score: p.score,
        shotsFired: p.shotsFired,
        hitsLanded: p.hitsLanded,
      })),
      finishedAt: new Date(),
    });
  }
}

/** Nombre y avatar salen de la base de datos, no de lo que diga el cliente. */
export class MongoBattleUserDirectory {
  constructor(private readonly mongo: MongoConnection) {}

  async find(userId: string): Promise<BattleUser | null> {
    const users = await this.mongo.collection<UserDoc>("users");
    const user = await users.findOne({ _id: userId }, { projection: { name: 1, avatarUrl: 1 } });
    return user ? { id: user._id, name: user.name, avatarUrl: user.avatarUrl } : null;
  }
}

export class TimerBattleScheduler implements BattleScheduler {
  after(ms: number, task: () => Promise<void>): void {
    setTimeout(() => void task().catch(() => undefined), ms);
  }
}
