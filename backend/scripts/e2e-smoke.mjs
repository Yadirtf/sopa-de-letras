/**
 * Prueba de humo de punta a punta contra un WordHive corriendo (local con
 * `npm run dev` o ya desplegado en Cloudflare):
 *
 *   BASE_URL=https://creathorx.<tu-subdominio>.workers.dev npm run test:e2e
 *
 * Registra dos jugadores, crea una sopa y una sala, juega una partida
 * completa por socket, prueba amistad + avisos y entra a una batalla.
 */
import { io } from "socket.io-client";

const BASE = (process.env.BASE_URL ?? "http://127.0.0.1:8787").replace(/\/+$/, "");
const API = `${BASE}/api/v1`;
const stamp = Date.now().toString(36);
let step = 0;
const ok = (msg) => console.log(`  ✓ ${++step}. ${msg}`);
const fail = (msg) => {
  console.error(`  ✗ ${msg}`);
  process.exit(1);
};

async function http(method, path, body, token) {
  const res = await fetch(`${API}${path}`, {
    method,
    headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const json = await res.json().catch(() => null);
  if (!res.ok) fail(`${method} ${path} -> ${res.status} ${JSON.stringify(json)}`);
  return json;
}

function connect(namespace, token) {
  return new Promise((resolve, reject) => {
    const socket = io(`${BASE}${namespace}`, { transports: ["websocket"], auth: { token }, forceNew: true });
    socket.once("connect", () => resolve(socket));
    socket.once("connect_error", (err) => reject(err));
  });
}

const once = (socket, event, ms = 15000) =>
  new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`sin evento ${event}`)), ms);
    socket.once(event, (data) => {
      clearTimeout(timer);
      resolve(data);
    });
  });

/** Busca una palabra en la sopa en las 8 direcciones (como haria el jugador). */
function findWord(grid, word) {
  const dirs = [[0, 1], [1, 0], [1, 1], [-1, 1], [0, -1], [-1, 0], [-1, -1], [1, -1]];
  for (let r = 0; r < grid.length; r++)
    for (let c = 0; c < grid[r].length; c++)
      for (const [dr, dc] of dirs) {
        const end = [r + dr * (word.length - 1), c + dc * (word.length - 1)];
        if (end[0] < 0 || end[1] < 0 || end[0] >= grid.length || end[1] >= grid[0].length) continue;
        let match = true;
        for (let i = 0; i < word.length && match; i++) match = grid[r + dr * i][c + dc * i] === word[i];
        if (match) return { start: [r, c], end };
      }
  return null;
}

async function main() {
  console.log(`WordHive e2e contra ${BASE}`);
  const health = await (await fetch(`${BASE}/health`)).json();
  if (health.database !== "ok") fail(`health: ${JSON.stringify(health)}`);
  ok(`health ok (push: ${health.push})`);

  const players = [];
  for (const name of ["Abeja", "Panal"]) {
    const reg = await http("POST", "/auth/register", { name: `${name}${stamp}`.slice(0, 20), age: 12, email: `${name.toLowerCase()}.${stamp}@e2e.test`, pin: "1234" });
    const login = await http("POST", "/auth/login", { email: reg.user.email, pin: "1234" });
    players.push({ ...login.user, token: login.tokens.accessToken });
  }
  const [a, b] = players;
  ok("registro + login de 2 jugadores");
  const me = await http("GET", "/users/me", undefined, a.token);
  if (me.id !== a.id) fail("perfil incorrecto");
  ok("perfil /users/me");

  const words = ["ABEJA", "PANAL", "MIEL", "FLOR", "POLEN"];
  const sopa = await http("POST", "/word-searches", { title: `Sopa e2e ${stamp}`, category: "Naturaleza", difficulty: "EASY", gridSize: 10, words }, a.token);
  const sopaId = sopa.id ?? sopa.data?.id;
  const catalog = await http("GET", `/word-searches?limit=1`);
  if (!catalog.items?.length && !catalog.data?.items?.length) fail(`catalogo vacio ${JSON.stringify(catalog)}`);
  await http("GET", `/categories?search=NATU`);
  ok("sopa creada, catalogo y temas");

  const room = (await http("POST", "/rooms", { wordSearchId: sopaId }, a.token)).data;
  const [sa, sb] = await Promise.all([connect("/", a.token), connect("/", b.token)]);
  for (const [socket, p] of [[sa, a], [sb, b]]) {
    const joined = await socket.timeout(8000).emitWithAck("room:join", { roomCode: room.code, userId: p.id, username: p.name });
    if (!joined.success) fail(`room:join ${JSON.stringify(joined)}`);
  }
  ok(`sala ${room.code} con 2 jugadores por socket`);

  sb.emit("room:toggle_ready", { roomCode: room.code, userId: b.id, isReady: true });
  await once(sa, "player:ready_changed");
  const started = once(sa, "game:started", 20000);
  sa.emit("game:start", { roomCode: room.code, userId: a.id });
  await once(sb, "game:countdown");
  const game = await started;
  ok("cuenta atras y partida iniciada");

  const ended = once(sb, "game:ended", 20000);
  for (const word of game.words.map((w) => (typeof w === "string" ? w : w.word))) {
    const coords = findWord(game.grid, word);
    if (!coords) fail(`no encontre ${word} en la sopa`);
    const res = await sa.timeout(8000).emitWithAck("word:submit", { roomCode: room.code, userId: a.id, word, coordinates: coords });
    if (!res.success) fail(`word:submit ${word}: ${JSON.stringify(res)}`);
  }
  const result = await ended;
  ok(`partida terminada: ${JSON.stringify(result).slice(0, 80)}...`);

  const social = await connect("/", b.token);
  const notified = once(social, "notification:new", 10000).catch(() => null);
  await http("POST", "/friends/requests", { userId: b.id }, a.token);
  const inbox = await http("GET", "/friends/requests", undefined, b.token);
  const requestId = (inbox.incoming ?? inbox.data?.incoming ?? [])[0]?.id;
  if (!requestId) fail(`sin solicitud: ${JSON.stringify(inbox)}`);
  await http("PATCH", `/friends/requests/${requestId}`, { action: "ACCEPT" }, b.token);
  const friends = await http("GET", "/friends", undefined, a.token);
  if (!JSON.stringify(friends).includes(b.id)) fail(`amistad no guardada ${JSON.stringify(friends)}`);
  await http("GET", "/notifications", undefined, b.token);
  ok(`amistad aceptada y avisos (tiempo real: ${(await notified) ? "si" : "no llego"})`);

  const battle = (await http("POST", "/battle/rooms", { terrain: "bosque" }, a.token)).data;
  const bs = await connect("/battle", a.token);
  const joinedBattle = await bs.timeout(8000).emitWithAck("join", { code: battle.code });
  if (!joinedBattle.ok) fail(`battle join ${JSON.stringify(joinedBattle)}`);
  ok(`batalla ${battle.code} creada y unida por /battle`);

  for (const s of [sa, sb, social, bs]) s.close();
  console.log("\nTodo OK ✅");
  process.exit(0);
}

main().catch((err) => fail(err.stack ?? err.message));
