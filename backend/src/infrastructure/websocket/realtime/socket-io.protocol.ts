/**
 * Protocolo de Socket.IO v4 (Engine.IO v4 + paquetes Socket.IO v5) solo por
 * WebSocket y en texto, que es lo que usan la app Flutter y la version web
 * (`socket_io_client` con `transports: ['websocket', ...]`).
 * Referencia: https://socket.io/docs/v4/socket-io-protocol/
 */
export const EnginePacket = { OPEN: "0", CLOSE: "1", PING: "2", PONG: "3", MESSAGE: "4", NOOP: "6" } as const;

export enum PacketType {
  CONNECT = 0,
  DISCONNECT = 1,
  EVENT = 2,
  ACK = 3,
  CONNECT_ERROR = 4,
  BINARY_EVENT = 5,
  BINARY_ACK = 6,
}

export interface SocketPacket {
  type: PacketType;
  nsp: string;
  id?: number;
  data?: unknown;
}

export function encodePacket(packet: SocketPacket): string {
  let out = String(packet.type);
  if (packet.nsp && packet.nsp !== "/") out += `${packet.nsp},`;
  if (packet.id !== undefined) out += String(packet.id);
  if (packet.data !== undefined) out += JSON.stringify(packet.data);
  return EnginePacket.MESSAGE + out;
}

/** Decodifica el contenido de un mensaje Engine.IO (sin el "4" inicial). Lanza si no es valido. */
export function decodePacket(str: string): SocketPacket {
  const type = Number(str.charAt(0));
  if (!(type in PacketType)) throw new Error(`Tipo de paquete desconocido: ${str.charAt(0)}`);
  if (type === PacketType.BINARY_EVENT || type === PacketType.BINARY_ACK) {
    throw new Error("Los paquetes binarios no estan soportados");
  }

  let i = 1;
  let nsp = "/";
  if (str.charAt(i) === "/") {
    const comma = str.indexOf(",", i);
    nsp = comma === -1 ? str.slice(i) : str.slice(i, comma);
    i = comma === -1 ? str.length : comma + 1;
  }

  let idText = "";
  while (i < str.length && /\d/.test(str.charAt(i))) idText += str.charAt(i++);
  const packet: SocketPacket = { type, nsp };
  if (idText) packet.id = Number(idText);

  const rest = str.slice(i);
  if (rest) packet.data = JSON.parse(rest);
  if (type === PacketType.EVENT && (!Array.isArray(packet.data) || typeof packet.data[0] !== "string")) {
    throw new Error("Evento sin nombre");
  }
  return packet;
}
