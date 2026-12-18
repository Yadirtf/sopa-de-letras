/**
 * Enlaces publicos de una sala. La version web del juego vive en `/jugar`
 * de la landing: el enlace abre el navegador y entra directo al lobby, y el
 * mismo enlace va dentro del QR.
 */
let playUrl = "http://localhost:8787/jugar";

/** Se llama al arrancar con PLAY_URL (o con el dominio por el que llega la primera peticion). */
export function configureRoomLinks(url: string): void {
  playUrl = url.replace(/\/+$/, "");
}

export function roomLinks(code: string): { shareUrl: string; deepLink: string; qrData: string } {
  const upper = code.toUpperCase();
  const shareUrl = `${playUrl}/room/${upper}`;
  return { shareUrl, deepLink: `wordhive://room/${upper}`, qrData: shareUrl };
}

/** Enlace de una sala de La Batalla Mas Temida (la app lo abre en /batalla/CODIGO). */
export function battleLinks(code: string): { shareUrl: string; deepLink: string } {
  const upper = code.toUpperCase();
  return { shareUrl: `${playUrl}/batalla/${upper}`, deepLink: `wordhive://batalla/${upper}` };
}
