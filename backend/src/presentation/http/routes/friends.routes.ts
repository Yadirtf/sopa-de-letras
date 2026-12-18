import { HttpRouter } from "../server/http.types";
import { FriendsController } from "../controllers/friends.controller";

export async function friendsRoutes(
  app: HttpRouter,
  options: { friendsController: FriendsController; authMiddleware: any }
) {
  const { friendsController: c, authMiddleware } = options;
  const auth = { preHandler: [authMiddleware] };

  app.get("/", auth, c.list);
  app.get("/search", auth, c.search);
  app.get("/requests", auth, c.requests);
  app.post("/requests", auth, c.sendRequest);
  app.patch("/requests/:requestId", auth, c.respondRequest);
  app.delete("/:userId", auth, c.remove);
  app.post("/:userId/invite", auth, c.invite);
}
