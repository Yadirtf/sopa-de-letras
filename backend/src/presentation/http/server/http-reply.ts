import { HttpLogger, HttpReply } from "./http.types";

/** Respuesta que se va armando y al final se convierte en un `Response` estandar. */
export class BufferedReply implements HttpReply {
  private _status = 200;
  private _sent = false;
  private _payload: unknown = undefined;
  private readonly headers = new Headers();

  constructor(public log: HttpLogger) {}

  get sent(): boolean {
    return this._sent;
  }

  get statusCode(): number {
    return this._status;
  }

  status(code: number): HttpReply {
    this._status = code;
    return this;
  }

  code(code: number): HttpReply {
    return this.status(code);
  }

  header(name: string, value: string): HttpReply {
    this.headers.set(name, value);
    return this;
  }

  send(payload?: unknown): HttpReply {
    this._payload = payload;
    this._sent = true;
    return this;
  }

  toResponse(): Response {
    const payload = this._payload;
    if (payload === undefined || payload === null || this._status === 204) {
      return new Response(null, { status: this._status, headers: this.headers });
    }
    if (typeof payload === "string") {
      if (!this.headers.has("content-type")) this.headers.set("content-type", "text/plain; charset=utf-8");
      return new Response(payload, { status: this._status, headers: this.headers });
    }
    this.headers.set("content-type", "application/json; charset=utf-8");
    return new Response(JSON.stringify(payload), { status: this._status, headers: this.headers });
  }
}
