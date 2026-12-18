import { HttpRouter } from "../server/http.types";
import { CategoryController } from "../controllers/category.controller";

export async function categoryRoutes(
  app: HttpRouter,
  options: { categoryController: CategoryController; authMiddleware: any }
) {
  const { categoryController: c, authMiddleware } = options;

  app.get("/", c.search);
  app.post("/", { preHandler: [authMiddleware] }, c.create);
}
