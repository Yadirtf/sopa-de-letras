import { BufferedReply } from "./http-reply";
import { HttpHandler, HttpPlugin, HttpRequest, HttpRouter, RouteOptions, consoleLogger } from "./http.types";

type Route = { method: string; segments: string[]; preHandlers: HttpHandler[]; handler: HttpHandler };

const normalize = (path: string) => "/" + path.split("/").filter(Boolean).join("/");

/**
 * Enrutador minimo con la API de Fastify que usaba el proyecto
 * (`register` con prefijo, `get/post/...` y `preHandler`). Recibe un
 * `Request` estandar y devuelve un `Response`: funciona en Workers.
 */
export class HttpApp implements HttpRouter {
  private readonly routes: Route[];

  constructor(private readonly prefix = "", routes?: Route[]) {
    this.routes = routes ?? [];
  }

  get(path: string, a: RouteOptions | HttpHandler, b?: HttpHandler): void { this.add("GET", path, a, b); }
  post(path: string, a: RouteOptions | HttpHandler, b?: HttpHandler): void { this.add("POST", path, a, b); }
  put(path: string, a: RouteOptions | HttpHandler, b?: HttpHandler): void { this.add("PUT", path, a, b); }
  patch(path: string, a: RouteOptions | HttpHandler, b?: HttpHandler): void { this.add("PATCH", path, a, b); }
  delete(path: string, a: RouteOptions | HttpHandler, b?: HttpHandler): void { this.add("DELETE", path, a, b); }

  async register<O extends object>(plugin: HttpPlugin<O>, options: O & { prefix?: string }): Promise<void> {
    await plugin(new HttpApp(normalize(this.prefix + (options.prefix ?? "")), this.routes), options);
  }

  async handle(request: Request): Promise<Response> {
    const url = new URL(request.url);
    const segments = normalize(url.pathname).split("/").filter(Boolean);
    const candidates = this.routes.filter((r) => matchParams(r.segments, segments) !== null);
    const route = candidates.find((r) => r.method === request.method)
      ?? (request.method === "HEAD" ? candidates.find((r) => r.method === "GET") : undefined);
    const reply = new BufferedReply(consoleLogger);
    if (!route) {
      const message = `Route ${request.method}:${url.pathname} not found`;
      reply.status(404).send({ message, error: "Not Found", statusCode: 404 });
      return reply.toResponse();
    }

    let body: unknown = undefined;
    try {
      body = await readBody(request);
    } catch {
      reply.status(400).send({ statusCode: 400, error: "Bad Request", message: "Body is not valid JSON" });
      return reply.toResponse();
    }
    const req: HttpRequest = {
      method: request.method,
      url: url.pathname + url.search,
      headers: Object.fromEntries(request.headers),
      body,
      params: matchParams(route.segments, segments) ?? {},
      query: Object.fromEntries(url.searchParams),
      log: consoleLogger,
    };

    try {
      for (const pre of route.preHandlers) {
        await pre(req, reply);
        if (reply.sent) return reply.toResponse();
      }
      const result = await route.handler(req, reply);
      if (!reply.sent && result !== undefined && result !== reply) reply.send(result);
    } catch (err) {
      console.error(`[HTTP ${req.method}] ${req.url}`, err);
      reply.status(500).send({ statusCode: 500, error: "Internal Server Error", message: "Algo salio mal. Intenta de nuevo" });
    }
    return reply.toResponse();
  }

  private add(method: string, path: string, a: RouteOptions | HttpHandler, b?: HttpHandler): void {
    const options = typeof a === "function" ? {} : a;
    const handler = typeof a === "function" ? a : b!;
    const segments = normalize(this.prefix + "/" + path).split("/").filter(Boolean);
    this.routes.push({ method, segments, preHandlers: options.preHandler ?? [], handler });
  }
}

/** Compara la ruta (`/rooms/:code`) con la URL y devuelve los parametros, o null si no coincide. */
function matchParams(pattern: string[], actual: string[]): Record<string, string> | null {
  if (pattern.length !== actual.length) return null;
  const params: Record<string, string> = {};
  for (let i = 0; i < pattern.length; i++) {
    if (pattern[i].startsWith(":")) params[pattern[i].slice(1)] = decodeURIComponent(actual[i]);
    else if (pattern[i] !== actual[i]) return null;
  }
  return params;
}

async function readBody(request: Request): Promise<unknown> {
  if (request.method === "GET" || request.method === "HEAD") return undefined;
  const text = await request.text();
  if (!text) return undefined;
  const type = request.headers.get("content-type") ?? "";
  return type.includes("application/json") || /^[\[{]/.test(text.trim()) ? JSON.parse(text) : text;
}
