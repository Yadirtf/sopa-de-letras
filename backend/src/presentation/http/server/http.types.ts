import { TokenPayload } from "../../../domain/services/token.service.interface";

/**
 * Peticion y respuesta HTTP con la misma forma que usaban los controladores
 * con Fastify (`req.body`, `req.params`, `reply.status(201).send(...)`), pero
 * sin depender de Node: corre igual en Cloudflare Workers.
 */
export interface HttpLogger {
  info(...args: unknown[]): void;
  warn(...args: unknown[]): void;
  error(...args: unknown[]): void;
}

export interface HttpRequest {
  method: string;
  url: string;
  headers: Record<string, string | undefined>;
  body: unknown;
  params: Record<string, string>;
  query: Record<string, string>;
  /** Lo rellena el middleware de autenticacion. */
  user?: TokenPayload;
  log: HttpLogger;
}

export interface HttpReply {
  readonly sent: boolean;
  readonly statusCode: number;
  log: HttpLogger;
  status(code: number): HttpReply;
  code(code: number): HttpReply;
  header(name: string, value: string): HttpReply;
  send(payload?: unknown): HttpReply;
}

export type HttpHandler = (request: HttpRequest, reply: HttpReply) => unknown;

export interface RouteOptions {
  preHandler?: HttpHandler[];
}

export type HttpPlugin<O> = (app: HttpRouter, options: O) => void | Promise<void>;

export interface HttpRouter {
  get(path: string, optionsOrHandler: RouteOptions | HttpHandler, handler?: HttpHandler): void;
  post(path: string, optionsOrHandler: RouteOptions | HttpHandler, handler?: HttpHandler): void;
  put(path: string, optionsOrHandler: RouteOptions | HttpHandler, handler?: HttpHandler): void;
  patch(path: string, optionsOrHandler: RouteOptions | HttpHandler, handler?: HttpHandler): void;
  delete(path: string, optionsOrHandler: RouteOptions | HttpHandler, handler?: HttpHandler): void;
  register<O extends object>(plugin: HttpPlugin<O>, options: O & { prefix?: string }): Promise<void>;
}

export const consoleLogger: HttpLogger = {
  info: (...args) => console.log(...args),
  warn: (...args) => console.warn(...args),
  error: (...args) => console.error(...args),
};
