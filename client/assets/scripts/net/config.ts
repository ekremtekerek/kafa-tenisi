/** Match server port (dev). Production will use wss:// behind TLS. */
export const DEV_SERVER_PORT = 3720;

/**
 * Where the match server is.
 * - Web: `?server=ws://host:port` overrides; default is the page's own host.
 * - Native dev build: 127.0.0.1, reached over USB with `adb reverse tcp:3720 tcp:3720`.
 */
export function serverUrl(isNative: boolean): string {
  const loc = (globalThis as { location?: { hostname?: string; search?: string } }).location;
  if (!isNative && loc && loc.hostname) {
    const q = new URLSearchParams(loc.search ?? '').get('server');
    if (q) return q;
    return `ws://${loc.hostname}:${DEV_SERVER_PORT}`;
  }
  return `ws://127.0.0.1:${DEV_SERVER_PORT}`;
}
