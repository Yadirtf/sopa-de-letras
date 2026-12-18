import { HttpRouter } from "../server/http.types";
import { RoomController } from "../controllers/room.controller";

export async function roomRoutes(
  app: HttpRouter,
  options: { roomController: RoomController; authMiddleware: any }
): Promise<void> {
  const { roomController, authMiddleware } = options;

  // Crear sala (requiere autenticacion)
  app.post(
    "/",
    { preHandler: [authMiddleware] },
    async (request, reply) => roomController.create(request, reply)
  );

  // Obtener info publica de sala por codigo
  app.get(
    "/:code",
    async (request, reply) => roomController.getByCode(request, reply)
  );
}
