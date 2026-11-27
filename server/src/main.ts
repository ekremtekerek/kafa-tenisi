import { startServer } from './server';

const port = Number(process.env.PORT ?? 3720);
// Rankings persist in a SQLite file next to the server (DB_FILE overrides).
const server = await startServer(port, (m) => console.log(new Date().toISOString(), m), { dbFile: process.env.DB_FILE ?? 'kafa-tenisi.db' });
console.log(`Kafa Tenisi match server on :${server.port}`);
setInterval(() => {
  const s = server.stats;
  console.log(`connected=${s.connected} queued=${s.queued} matches=${s.matches} desyncs=${s.desyncs} relayed=${s.relayed}`);
}, 60_000);
