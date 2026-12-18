import { MongoConnection } from "../../infrastructure/database/mongo/mongo.connection";
import { KeyValueStore } from "../../infrastructure/cache/key-value-store";
import { MongoRoomRepository } from "../../infrastructure/database/repositories/mongo-room.repository";
import { MongoWordSearchRepository } from "../../infrastructure/database/repositories/mongo-word-search.repository";
import { KvRoomCache } from "../../infrastructure/cache/kv-room.cache";
import { RoomManagerService } from "../../application/services/room-manager.service";
import { RoomLifecycleService } from "../../application/services/room-lifecycle.service";
import { RoomRematchService } from "../../application/services/room-rematch.service";
import { RoomConnectionService } from "../../application/services/room-connection.service";
import { WordSearchGeneratorService } from "../../domain/services/word-search-generator.service";
import { CreateRoomUseCase } from "../../application/use-cases/create-room.use-case";
import { GetRoomByCodeUseCase } from "../../application/use-cases/get-room-by-code.use-case";
import { FinishGameUseCase } from "../../application/use-cases/finish-game.use-case";
import { RoomController } from "../http/controllers/room.controller";
import { RoomEventsHandler } from "../../infrastructure/websocket/handlers/room-events.handler";
import { GameEventsHandler } from "../../infrastructure/websocket/handlers/game-events.handler";
import { SocketDispatcher } from "../../infrastructure/websocket/handlers/socket-dispatcher";
import { RoomDisconnectHandler } from "../../infrastructure/websocket/handlers/room-disconnect.handler";
import { SocialContainer } from "./social.container";

export function createRoomContainer(mongo: MongoConnection, kv: KeyValueStore, social?: SocialContainer) {
  const roomRepo = new MongoRoomRepository(mongo);
  const wordSearchRepo = new MongoWordSearchRepository(mongo);
  const roomCache = new KvRoomCache(kv);
  const generatorService = new WordSearchGeneratorService();

  const roomManager = new RoomManagerService(roomCache);
  const rematchService = new RoomRematchService(roomCache, generatorService);
  const roomLifecycle = new RoomLifecycleService(roomCache);

  const createRoomUseCase = new CreateRoomUseCase(roomRepo, wordSearchRepo, roomCache);
  const getRoomByCodeUseCase = new GetRoomByCodeUseCase(roomCache, roomRepo);
  const finishGameUseCase = new FinishGameUseCase(roomRepo, roomCache, social?.dispatcher);
  social?.bindRoomReader(roomCache);

  const roomController = new RoomController(createRoomUseCase, getRoomByCodeUseCase);

  const roomEventsHandler = new RoomEventsHandler(roomManager, roomLifecycle, social?.socketBindings.roomLifecycle);
  const gameEventsHandler = new GameEventsHandler(roomManager, finishGameUseCase, rematchService, roomLifecycle);
  const disconnectHandler = new RoomDisconnectHandler(roomManager, new RoomConnectionService(roomCache));
  const socketDispatcher = new SocketDispatcher(
    roomEventsHandler,
    gameEventsHandler,
    disconnectHandler,
    social?.socketBindings
  );

  return {
    roomController,
    socketDispatcher,
    roomManager,
    createRoomUseCase,
    finishGameUseCase,
  };
}
