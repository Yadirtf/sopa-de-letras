import { HttpRouter } from "../server/http.types";
import { UserController } from "../controllers/user.controller";

export async function userRoutes(
  app: HttpRouter,
  options: {
    userController: UserController;
    authMiddleware: any;
  }
) {
  const { userController, authMiddleware } = options;

  app.get("/me", { preHandler: [authMiddleware] }, userController.getProfile);
  app.patch("/me", { preHandler: [authMiddleware] }, userController.updateProfile);
  app.put("/me/pin", { preHandler: [authMiddleware] }, userController.updatePin);
}
