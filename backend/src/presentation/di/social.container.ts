import { MongoConnection } from "../../infrastructure/database/mongo/mongo.connection";
import { KeyValueStore } from "../../infrastructure/cache/key-value-store";
import { ITokenService } from "../../domain/services/token.service.interface";
import { ISessionCacheService } from "../../domain/services/session-cache.interface";
import { IRoomStateReader } from "../../domain/services/room-state-reader.interface";
import { MongoFriendshipRepository } from "../../infrastructure/database/repositories/mongo-friendship.repository";
import { MongoFriendRequestRepository } from "../../infrastructure/database/repositories/mongo-friend-request.repository";
import { MongoNotificationRepository } from "../../infrastructure/database/repositories/mongo-notification.repository";
import { MongoPushDeviceRepository } from "../../infrastructure/database/repositories/mongo-push-device.repository";
import { IPushSender } from "../../domain/services/push-sender.interface";
import { KvPresenceCache } from "../../infrastructure/cache/kv-presence.cache";
import { KvCooldownCache } from "../../infrastructure/cache/kv-cooldown.cache";
import { SocketIoRealtimeGateway } from "../../infrastructure/websocket/socket-io-realtime.gateway";
import { PresenceEventsHandler } from "../../infrastructure/websocket/handlers/presence-events.handler";
import { RoomLifecycleListener } from "../../infrastructure/websocket/handlers/room-events.handler";
import { NotificationDispatcher } from "../../application/services/notification-dispatcher.service";
import { PushNotifier } from "../../application/services/push-notifier.service";
import { FriendshipAnnouncer } from "../../application/services/friendship-announcer.service";
import { PresenceBroadcaster } from "../../application/services/presence-broadcaster.service";
import { SearchPlayersUseCase } from "../../application/use-cases/search-players.use-case";
import { SendFriendRequestUseCase } from "../../application/use-cases/send-friend-request.use-case";
import { RespondFriendRequestUseCase } from "../../application/use-cases/respond-friend-request.use-case";
import { GetFriendsUseCase } from "../../application/use-cases/get-friends.use-case";
import { GetFriendRequestsUseCase } from "../../application/use-cases/get-friend-requests.use-case";
import { RemoveFriendUseCase } from "../../application/use-cases/remove-friend.use-case";
import { InviteFriendToRoomUseCase } from "../../application/use-cases/invite-friend-to-room.use-case";
import { ListNotificationsUseCase } from "../../application/use-cases/list-notifications.use-case";
import { MarkNotificationsReadUseCase } from "../../application/use-cases/mark-notifications-read.use-case";
import { ManagePushDeviceUseCase } from "../../application/use-cases/manage-push-device.use-case";
import { FriendsController } from "../http/controllers/friends.controller";
import { NotificationsController } from "../http/controllers/notifications.controller";

export interface SocialContainerDeps {
  mongo: MongoConnection;
  kv: KeyValueStore;
  tokenService: ITokenService;
  sessionCache: ISessionCacheService;
  pushSender: IPushSender;
}

/**
 * Composicion del Ecosistema Social (EP-05).
 * Se construye en dos tiempos: primero todo lo HTTP, y `bindRoomReader` /
 * `bindBattleReader` cuando ya existen las salas de cada juego.
 */
export function createSocialContainer(deps: SocialContainerDeps) {
  const friendships = new MongoFriendshipRepository(deps.mongo);
  const requests = new MongoFriendRequestRepository(deps.mongo);
  const notifications = new MongoNotificationRepository(deps.mongo);
  const presence = new KvPresenceCache(deps.kv);
  const cooldown = new KvCooldownCache(deps.kv);
  const gateway = new SocketIoRealtimeGateway();

  const pushDevices = new MongoPushDeviceRepository(deps.mongo);
  const pushNotifier = new PushNotifier(pushDevices, deps.pushSender);
  const dispatcher = new NotificationDispatcher(notifications, gateway, undefined, pushNotifier);
  const announcer = new FriendshipAnnouncer(dispatcher, gateway);
  const broadcaster = new PresenceBroadcaster(presence, friendships, gateway);

  let roomReader: IRoomStateReader | null = null;
  let battleReader: IRoomStateReader | null = null;
  const lazyRoomReader: IRoomStateReader = {
    getRoom: (code, game) => {
      const reader = game === "battle" ? battleReader : roomReader;
      return reader ? reader.getRoom(code) : Promise.resolve(null);
    },
  };

  const friendsController = new FriendsController({
    search: new SearchPlayersUseCase(friendships),
    sendRequest: new SendFriendRequestUseCase(friendships, requests, dispatcher, announcer),
    respondRequest: new RespondFriendRequestUseCase(friendships, requests, announcer, gateway),
    getFriends: new GetFriendsUseCase(friendships, presence),
    getRequests: new GetFriendRequestsUseCase(requests),
    removeFriend: new RemoveFriendUseCase(friendships, requests, gateway),
    inviteToRoom: new InviteFriendToRoomUseCase(friendships, lazyRoomReader, cooldown, dispatcher, gateway),
  });
  const notificationsController = new NotificationsController(
    new ListNotificationsUseCase(notifications),
    new MarkNotificationsReadUseCase(notifications),
    new ManagePushDeviceUseCase(pushDevices)
  );

  const roomLifecycle: RoomLifecycleListener = {
    onPlayerJoined: (userId, roomCode) => void broadcaster.joinedRoom(userId, roomCode).catch(() => undefined),
    onPlayerLeft: (userId) => void broadcaster.leftRoom(userId).catch(() => undefined),
  };

  return {
    friendsController,
    notificationsController,
    dispatcher,
    socketBindings: {
      presenceHandler: new PresenceEventsHandler(deps.tokenService, deps.sessionCache, broadcaster),
      roomLifecycle,
      onServerReady: gateway.attach.bind(gateway),
    },
    bindRoomReader: (reader: IRoomStateReader) => {
      roomReader = reader;
    },
    bindBattleReader: (reader: IRoomStateReader) => {
      battleReader = reader;
    },
  };
}

export type SocialContainer = ReturnType<typeof createSocialContainer>;
