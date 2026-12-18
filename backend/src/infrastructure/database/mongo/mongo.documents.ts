/**
 * Forma de los documentos en MongoDB. Los ids siguen siendo UUID en texto
 * (`_id`), igual que en PostgreSQL, asi los tokens, enlaces y datos migrados
 * siguen siendo validos.
 */
export interface UserDoc {
  _id: string;
  name: string;
  age: number;
  email: string;
  pinHash: string;
  avatarUrl: string | null;
  isOnline: boolean;
  isGuest: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface PasswordResetDoc {
  _id: string;
  userId: string;
  token: string;
  otpCode: string;
  expiresAt: Date;
  usedAt: Date | null;
  createdAt: Date;
}

export interface WordSearchDoc {
  _id: string;
  title: string;
  description: string | null;
  category: string;
  difficulty: string;
  language: string;
  grid: unknown;
  words: unknown;
  gridSize: number;
  creatorId: string;
  playCount: number;
  isPublic: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface CategoryDoc {
  _id: string;
  key: string;
  label: string;
  createdById: string | null;
  createdAt: Date;
}

export interface RoomDoc {
  _id: string;
  code: string;
  wordSearchId: string;
  hostUserId: string;
  status: "WAITING" | "IN_PROGRESS" | "FINISHED";
  startedAt: Date | null;
  endedAt: Date | null;
  createdAt: Date;
}

export interface RoomPlayerDoc {
  _id: string;
  roomId: string;
  userId: string;
  wordsFound: string[];
  score: number;
  rank: number | null;
  joinedAt: Date;
  finishedAt: Date | null;
}

export interface FriendshipDoc {
  _id: string;
  userAId: string;
  userBId: string;
  createdAt: Date;
}

export interface FriendRequestDoc {
  _id: string;
  senderId: string;
  recipientId: string;
  status: "PENDING" | "ACCEPTED" | "REJECTED";
  createdAt: Date;
  updatedAt: Date;
}

export interface NotificationDoc {
  _id: string;
  recipientId: string;
  senderId: string | null;
  type: string;
  payload: Record<string, unknown>;
  isRead: boolean;
  createdAt: Date;
}

export interface PushDeviceDoc {
  _id: string; // el token FCM es la clave
  userId: string;
  platform: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface BattleMatchDoc {
  _id: string;
  code: string;
  terrain: string;
  cols: number;
  rows: number;
  winnerUserId: string | null;
  endReason: string;
  players: unknown[];
  finishedAt: Date;
}

/** Datos publicos de un jugador (lo unico que ven los demas). */
export const PUBLIC_PROJECTION = { _id: 1, name: 1, avatarUrl: 1 } as const;

export function toPublicPlayer(doc: Pick<UserDoc, "_id" | "name" | "avatarUrl">) {
  return { id: doc._id, name: doc.name, avatarUrl: doc.avatarUrl ?? null };
}
