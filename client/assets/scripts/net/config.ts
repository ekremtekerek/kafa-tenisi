/** Local development server port. */
export const DEV_SERVER_PORT = 3720;

/**
 * The live central server (matchmaking, rooms, rankings). It lists the match
 * regions itself, so adding a region never needs an app update.
 */
export const LIVE_SERVER = 'wss://kafatenisi.2-28-30-229.sslip.io';

/**
 * Where the central server is.
 * - Web: `?server=ws://host:port` (or `?server=live`) overrides; default is the
 *   page's own host on the dev port.
 * - Native: the live server.
 */
export function serverUrl(isNative: boolean): string {
  const loc = (globalThis as { location?: { hostname?: string; search?: string } }).location;
  if (!isNative && loc && loc.hostname) {
    const q = new URLSearchParams(loc.search ?? '').get('server');
    if (q) return q === 'live' ? LIVE_SERVER : q;
    return `ws://${loc.hostname}:${DEV_SERVER_PORT}`;
  }
  return LIVE_SERVER;
}
