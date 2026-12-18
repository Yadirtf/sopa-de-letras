import { HttpRouter } from "../server/http.types";
import { AuthController } from "../controllers/auth.controller";

export async function authRoutes(
  app: HttpRouter,
  options: { authController: AuthController }
) {
  const { authController } = options;

  app.post("/register", authController.register);
  app.post("/login", authController.login);
  app.post("/guest", authController.guestLogin);
  app.post("/forgot-pin", authController.forgotPin);
  app.post("/reset-pin", authController.resetPin);
}
