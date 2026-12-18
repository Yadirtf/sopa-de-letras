import { HttpRouter } from "../server/http.types";
import { NotificationsController } from "../controllers/notifications.controller";

export async function notificationsRoutes(
  app: HttpRouter,
  options: { notificationsController: NotificationsController; authMiddleware: any }
) {
  const { notificationsController: c, authMiddleware } = options;
  const auth = { preHandler: [authMiddleware] };

  app.get("/", auth, c.list);
  // read-all se registra antes que /:id/read para que no se interprete como un id.
  app.patch("/read-all", auth, c.markAllRead);
  app.patch("/:id/read", auth, c.markRead);
  // Telefonos para avisos push (FCM): alta al iniciar sesion, baja al salir.
  app.post("/devices", auth, c.registerDevice);
  app.delete("/devices", auth, c.unregisterDevice);
}
