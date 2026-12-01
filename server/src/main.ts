import { parseRegions, startServer, type Role } from './server';

/**
 * Environment:
 *   PORT          listen port (default 3720)
 *   ROLE          all | central | relay (default all)
 *   REGIONS       central: "eu=,us=wss://us.example.com" ('' = this server)
 *   RELAY_SECRET  shared by central and relays (required unless ROLE=all)
 *   CENTRAL_URL   relay: central's http(s) base URL for match events
 *   DB_FILE       central: SQLite file for rankings
 *   RESIDENT_BOTS central: computer players kept on the boards (default 12)
 *   OTA_DIR       folder served at /ota/ (game updates, tools/ota.mjs)
 *   ADMIN_TOKEN   password of the owner's player list at /admin (unset = off)
 */
const env = process.env;
const port = Number(env.PORT ?? 3720);
const role = (env.ROLE ?? 'all') as Role;
if (!['all', 'central', 'relay'].includes(role)) throw new Error(`ROLE must be all, central or relay (got ${role})`);
if (role !== 'all' && !env.RELAY_SECRET) throw new Error('RELAY_SECRET is required when central and relays run apart');
if (role === 'relay' && !env.CENTRAL_URL) throw new Error('CENTRAL_URL is required for a relay');

const server = await startServer(port, (m) => console.log(new Date().toISOString(), m), {
  role,
  regions: parseRegions(env.REGIONS),
  secret: env.RELAY_SECRET,
  centralUrl: env.CENTRAL_URL,
  dbFile: env.DB_FILE ?? 'kafa-tenisi.db',
  otaDir: env.OTA_DIR,
  adminToken: env.ADMIN_TOKEN,
  residentBots: Number(env.RESIDENT_BOTS ?? 12),
  newbies: env.NEWBIES !== '0',
});
console.log(`Kafa Tenisi server (${role}) on :${server.port}`);
setInterval(() => {
  const s = server.stats;
  console.log(`connected=${s.connected} queued=${s.queued} matches=${s.matches} desyncs=${s.desyncs} relayed=${s.relayed}`);
}, 60_000);

const stop = () => server.close().then(() => process.exit(0));
process.on('SIGTERM', stop);
process.on('SIGINT', stop);
// Tests on Windows (no SIGTERM): a line on stdin stops cleanly, so --cpu-prof gets written.
if (env.STOP_ON_STDIN === '1') process.stdin.once('data', () => void stop());
