import { HttpRouter } from "../server/http.types";
import { MongoConnection } from "../../../infrastructure/database/mongo/mongo.connection";
import { KeyValueStore } from "../../../infrastructure/cache/key-value-store";
import { MongoUserRepository } from "../../../infrastructure/database/repositories/mongo-user.repository";
import { MongoWordSearchRepository } from "../../../infrastructure/database/repositories/mongo-word-search.repository";
import { BcryptHashService } from "../../../infrastructure/security/bcrypt-hash.service";
import { JwtTokenService } from "../../../infrastructure/security/jwt-token.service";
import { KvSessionCache } from "../../../infrastructure/cache/kv-session.cache";
import { KvCatalogCache } from "../../../infrastructure/cache/kv-catalog.cache";
import { SmtpMailService } from "../../../infrastructure/mail/smtp-mail.service";
import { WordSearchGeneratorService } from "../../../domain/services/word-search-generator.service";
import { RegisterUserUseCase } from "../../../application/use-cases/register-user.use-case";
import { LoginUserUseCase } from "../../../application/use-cases/login-user.use-case";
import { GuestLoginUseCase } from "../../../application/use-cases/guest-login.use-case";
import { ForgotPinUseCase } from "../../../application/use-cases/forgot-pin.use-case";
import { ResetPinUseCase } from "../../../application/use-cases/reset-pin.use-case";
import { GetProfileUseCase } from "../../../application/use-cases/get-profile.use-case";
import { UpdateProfileUseCase } from "../../../application/use-cases/update-profile.use-case";
import { UpdatePinUseCase } from "../../../application/use-cases/update-pin.use-case";
import { GetCatalogListUseCase } from "../../../application/use-cases/get-catalog-list.use-case";
import { GetWordSearchDetailUseCase } from "../../../application/use-cases/get-word-search-detail.use-case";
import { PreviewWordSearchUseCase } from "../../../application/use-cases/preview-word-search.use-case";
import { CreateWordSearchUseCase } from "../../../application/use-cases/create-word-search.use-case";
import { GetMyWordSearchesUseCase } from "../../../application/use-cases/get-my-word-searches.use-case";
import { UpdateWordSearchUseCase } from "../../../application/use-cases/update-word-search.use-case";
import { DeleteWordSearchUseCase } from "../../../application/use-cases/delete-word-search.use-case";
import { AuthController } from "../controllers/auth.controller";
import { UserController } from "../controllers/user.controller";
import { CatalogController } from "../controllers/catalog.controller";
import { WordSearchEditorController } from "../controllers/word-search-editor.controller";
import { createAuthMiddleware } from "../middlewares/auth.middleware";
import { authRoutes } from "./auth.routes";
import { userRoutes } from "./user.routes";
import { wordSearchRoutes } from "./word-search.routes";
import { roomRoutes } from "./room.routes";
import { createRoomContainer } from "../../di/room.container";
import { createSocialContainer } from "../../di/social.container";
import { createCategoryContainer } from "../../di/category.container";
import { categoryRoutes } from "./category.routes";
import { friendsRoutes } from "./friends.routes";
import { notificationsRoutes } from "./notifications.routes";
import { Env } from "../../../config/env";
import { IPushSender } from "../../../domain/services/push-sender.interface";
import { createBattleModule } from "../../../games/battle/battle.module";

export interface AppDependencies {
  mongo: MongoConnection;
  kv: KeyValueStore;
  env: Env;
  pushSender: IPushSender;
}

/** Raiz de composicion: crea repositorios, casos de uso y controladores y registra las rutas. */
export async function registerRoutes(app: HttpRouter, deps: AppDependencies) {
  const { mongo, kv, env, pushSender } = deps;
  // Repositorios e infraestructura
  const userRepo = new MongoUserRepository(mongo);
  const wordSearchRepo = new MongoWordSearchRepository(mongo);
  const hashService = new BcryptHashService();
  const tokenService = new JwtTokenService(env.JWT_SECRET, env.JWT_ACCESS_EXPIRY, env.JWT_REFRESH_EXPIRY);
  const sessionCache = new KvSessionCache(kv);
  const catalogCache = new KvCatalogCache(kv);
  const generatorService = new WordSearchGeneratorService();
  const smtp = { host: env.SMTP_HOST, port: env.SMTP_PORT, user: env.SMTP_USER, pass: env.SMTP_PASS, from: env.SMTP_FROM };
  const mailService = new SmtpMailService(smtp);

  // Casos de uso
  const registerUseCase = new RegisterUserUseCase(userRepo, hashService, tokenService, mailService, sessionCache);
  const loginUseCase = new LoginUserUseCase(userRepo, hashService, tokenService, sessionCache);
  const guestLoginUseCase = new GuestLoginUseCase(userRepo, hashService, tokenService, sessionCache);
  const forgotPinUseCase = new ForgotPinUseCase(userRepo, mailService, sessionCache);
  const resetPinUseCase = new ResetPinUseCase(userRepo, hashService, mailService, sessionCache);
  const getProfileUseCase = new GetProfileUseCase(userRepo);
  const updateProfileUseCase = new UpdateProfileUseCase(userRepo);
  const updatePinUseCase = new UpdatePinUseCase(userRepo, hashService, mailService);
  const getCatalogListUseCase = new GetCatalogListUseCase(wordSearchRepo, catalogCache);
  const getWordSearchDetailUseCase = new GetWordSearchDetailUseCase(wordSearchRepo);
  const previewUseCase = new PreviewWordSearchUseCase(generatorService);
  const createWordSearchUseCase = new CreateWordSearchUseCase(wordSearchRepo, generatorService, catalogCache);
  const getMyWordSearchesUseCase = new GetMyWordSearchesUseCase(wordSearchRepo);
  const updateWordSearchUseCase = new UpdateWordSearchUseCase(wordSearchRepo, catalogCache);
  const deleteWordSearchUseCase = new DeleteWordSearchUseCase(wordSearchRepo, catalogCache);

  // Controladores y Middlewares
  const authController = new AuthController(registerUseCase, loginUseCase, guestLoginUseCase, forgotPinUseCase, resetPinUseCase);
  const userController = new UserController(getProfileUseCase, updateProfileUseCase, updatePinUseCase);
  const catalogController = new CatalogController(getCatalogListUseCase, getWordSearchDetailUseCase);
  const editorController = new WordSearchEditorController(
    previewUseCase,
    createWordSearchUseCase,
    getMyWordSearchesUseCase,
    updateWordSearchUseCase,
    deleteWordSearchUseCase
  );
  const authMiddleware = createAuthMiddleware(tokenService, sessionCache);

  // Social Container (Épica 5: Amigos, Presencia, Invitaciones y Notificaciones)
  const socialContainer = createSocialContainer({
    mongo,
    kv,
    tokenService,
    sessionCache,
    pushSender,
  });

  // Room Container (Épica 4: Multijugador Realtime)
  const roomContainer = createRoomContainer(mongo, kv, socialContainer);

  // Registro de rutas con prefijo de API v1
  await app.register(authRoutes, { prefix: "/api/v1/auth", authController });
  await app.register(userRoutes, { prefix: "/api/v1/users", userController, authMiddleware });
  await app.register(wordSearchRoutes, {
    prefix: "/api/v1/word-searches",
    catalogController,
    editorController,
    authMiddleware,
  });
  await app.register(categoryRoutes, {
    prefix: "/api/v1/categories",
    categoryController: createCategoryContainer(mongo).categoryController,
    authMiddleware,
  });
  await app.register(roomRoutes, {
    prefix: "/api/v1/rooms",
    roomController: roomContainer.roomController,
    authMiddleware,
  });

  await app.register(friendsRoutes, {
    prefix: "/api/v1/friends",
    friendsController: socialContainer.friendsController,
    authMiddleware,
  });
  await app.register(notificationsRoutes, {
    prefix: "/api/v1/notifications",
    notificationsController: socialContainer.notificationsController,
    authMiddleware,
  });

  // Segundo juego: modulo aparte con sus rutas y su propio socket (/battle).
  const presence = socialContainer.socketBindings.roomLifecycle;
  const battleModule = createBattleModule({ mongo, kv, tokenService, sessionCache, presence });
  socialContainer.bindBattleReader(battleModule.roomReader);
  await battleModule.registerRoutes(app, authMiddleware);

  return {
    socketDispatcher: roomContainer.socketDispatcher,
    attachGameSockets: battleModule.attachSocket,
  };
}
