import { startServer } from './server';

const port = Number(process.env.PORT ?? 3720);
const server = await startServer(port, (m) => console.log(new Date().toISOString(), m));
console.log(`Kafa Tenisi match server on :${server.port}`);
setInterval(() => {
  const s = server.stats;
  console.log(`connected=${s.connected} queued=${s.queued} matches=${s.matches} desyncs=${s.desyncs} relayed=${s.relayed}`);
}, 60_000);
