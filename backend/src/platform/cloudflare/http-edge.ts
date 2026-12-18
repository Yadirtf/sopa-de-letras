/** Utilidades HTTP del borde: JSON, CORS y cabeceras de seguridad. */

export function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8" },
  });
}

/** Igual que antes en Fastify: se acepta cualquier origen (app movil, web, localhost). */
function corsHeaders(request: Request): Record<string, string> {
  const origin = request.headers.get("origin");
  return {
    "access-control-allow-origin": origin ?? "*",
    "access-control-allow-credentials": "true",
    "access-control-allow-methods": "GET,POST,PUT,PATCH,DELETE,OPTIONS",
    "access-control-allow-headers": request.headers.get("access-control-request-headers") ?? "authorization,content-type",
    "access-control-max-age": "86400",
    vary: "Origin",
  };
}

export function preflight(request: Request): Response {
  return new Response(null, { status: 204, headers: corsHeaders(request) });
}

/** Agrega CORS y cabeceras de seguridad a una respuesta del backend (no a los WebSockets). */
export function decorate(request: Request, response: Response): Response {
  if (response.status === 101 || response.webSocket) return response;
  const decorated = new Response(response.body, response);
  for (const [name, value] of Object.entries(corsHeaders(request))) decorated.headers.set(name, value);
  decorated.headers.set("x-content-type-options", "nosniff");
  decorated.headers.set("x-frame-options", "DENY");
  decorated.headers.set("referrer-policy", "no-referrer");
  decorated.headers.set("strict-transport-security", "max-age=31536000; includeSubDomains");
  return decorated;
}
