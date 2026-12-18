import { describe, it, expect } from "vitest";
import { HttpApp } from "../../../src/presentation/http/server/http-app";
import { HttpReply, HttpRequest, HttpRouter } from "../../../src/presentation/http/server/http.types";

async function buildApp() {
  const app = new HttpApp();
  const guard = async (req: HttpRequest, reply: HttpReply) => {
    if (req.headers.authorization !== "Bearer ok") return reply.status(401).send({ message: "no" });
    req.user = { userId: "u1", email: "a@b.c", isGuest: false };
  };
  await app.register(
    async (scope: HttpRouter) => {
      scope.get("/", async () => ({ list: true }));
      scope.get("/mine", { preHandler: [guard] }, async (req) => ({ user: req.user?.userId }));
      scope.post("/:id/echo", async (req, reply) => reply.status(201).send({ id: req.params.id, body: req.body, q: req.query.x }));
    },
    { prefix: "/api/v1/things" }
  );
  return app;
}

const call = (app: HttpApp, method: string, path: string, init: RequestInit = {}) =>
  app.handle(new Request(`http://local${path}`, { method, ...init }));

describe("HttpApp (reemplazo de Fastify)", () => {
  it("resuelve prefijos, barra final y parametros", async () => {
    const app = await buildApp();
    expect(await (await call(app, "GET", "/api/v1/things/")).json()).toEqual({ list: true });
    const res = await call(app, "POST", "/api/v1/things/abc/echo?x=1", {
      body: JSON.stringify({ a: 1 }),
      headers: { "content-type": "application/json" },
    });
    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({ id: "abc", body: { a: 1 }, q: "1" });
  });

  it("corta en el preHandler y pasa el usuario autenticado", async () => {
    const app = await buildApp();
    expect((await call(app, "GET", "/api/v1/things/mine")).status).toBe(401);
    const ok = await call(app, "GET", "/api/v1/things/mine", { headers: { authorization: "Bearer ok" } });
    expect(await ok.json()).toEqual({ user: "u1" });
  });

  it("404 para rutas desconocidas y 400 para JSON invalido", async () => {
    const app = await buildApp();
    expect((await call(app, "GET", "/api/v1/nada")).status).toBe(404);
    const bad = await call(app, "POST", "/api/v1/things/a/echo", { body: "{mal", headers: { "content-type": "application/json" } });
    expect(bad.status).toBe(400);
  });
});
