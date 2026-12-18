import { describe, it, expect, vi } from "vitest";
import { decodePacket, encodePacket, PacketType } from "../../../src/infrastructure/websocket/realtime/socket-io.protocol";
import { RealtimeServer } from "../../../src/infrastructure/websocket/realtime/realtime.server";

describe("Protocolo Socket.IO v4", () => {
  it("codifica eventos con espacio y ack", () => {
    expect(encodePacket({ type: PacketType.EVENT, nsp: "/", data: ["hola", { a: 1 }] })).toBe('42["hola",{"a":1}]');
    expect(encodePacket({ type: PacketType.ACK, nsp: "/battle", id: 7, data: [{ ok: true }] })).toBe('43/battle,7[{"ok":true}]');
  });

  it("decodifica connect con auth, eventos con id y espacios", () => {
    expect(decodePacket('0/battle,{"token":"x"}')).toEqual({ type: 0, nsp: "/battle", data: { token: "x" } });
    expect(decodePacket('212["room:join",{"roomCode":"AB"}]')).toEqual({ type: 2, nsp: "/", id: 12, data: ["room:join", { roomCode: "AB" }] });
    expect(decodePacket("1/battle,")).toEqual({ type: 1, nsp: "/battle" });
  });

  it("rechaza paquetes binarios o eventos sin nombre", () => {
    expect(() => decodePacket('51-["x",{}]')).toThrow();
    expect(() => decodePacket("2[1]")).toThrow();
  });
});

describe("RealtimeServer", () => {
  function client(server: RealtimeServer) {
    const sent: string[] = [];
    const conn = server.accept({ send: (t) => sent.push(t), close: vi.fn() });
    return { sent, conn };
  }

  it("handshake, middleware, salas, ack y desconexion", async () => {
    const server = new RealtimeServer();
    const battle = server.of("/battle");
    battle.use((socket, next) => next(socket.handshake.auth.token === "ok" ? undefined : new Error("SESION_EXPIRADA")));
    const disconnected = vi.fn();
    battle.on("connection", (socket) => {
      socket.join("sala:1");
      socket.on("ping-me", (payload: { n: number }, ack: (r: unknown) => void) => ack({ n: payload.n + 1 }));
      socket.on("disconnect", disconnected);
    });

    const bad = client(server);
    bad.conn.onMessage('40/battle,{"token":"no"}');
    await vi.waitFor(() => expect(bad.sent.at(-1)).toBe('44/battle,{"message":"SESION_EXPIRADA"}'));

    const good = client(server);
    expect(good.sent[0]).toMatch(/^0\{"sid":/);
    good.conn.onMessage('40/battle,{"token":"ok"}');
    await vi.waitFor(() => expect(good.sent.at(-1)).toMatch(/^40\/battle,\{"sid":/));

    good.conn.onMessage('42/battle,5["ping-me",{"n":1}]');
    expect(good.sent.at(-1)).toBe('43/battle,5[{"n":2}]');

    battle.to("sala:1").emit("estado", { v: 1 });
    expect(good.sent.at(-1)).toBe('42/battle,["estado",{"v":1}]');
    expect(await battle.in("sala:1").fetchSockets()).toHaveLength(1);

    good.conn.onClose();
    expect(disconnected).toHaveBeenCalledWith("transport close");
    expect(await battle.in("sala:1").fetchSockets()).toHaveLength(0);
    good.conn.onClose();
    bad.conn.onClose();
  });
});
