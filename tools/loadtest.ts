/**
 * Load test: many simulated players matched in pairs, each playing a real
 * online match (hard bots press the buttons) over WebSockets, while the
 * server's /health is sampled for event-loop lag and memory.
 *
 *   node --import ./tools/ts-resolve.mjs tools/loadtest.ts [--pairs 100] [--seconds 40]
 *   ... [--url ws://host:port]     an already running TEST server (never the live one:
 *                                   load-test players would land in the real rankings)
 *
 * Without --url a fresh server is started in its own process (own event loop,
 * throw-away database), so the client simulation does not skew its lag.
 * Exit code 0 = all checks passed, 1 = a check failed (usable in scripts).
 */
import { spawn, type ChildProcess } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { OnlineMatch, type OnlineStatus } from '../client/assets/scripts/net/online';
import { Bot, BotLevels } from '../client/assets/scripts/sim/bot';

const args = process.argv.slice(2);
const opt = (n: string, d: number): number => {
  const i = args.indexOf(`--${n}`);
  return i >= 0 ? Number(args[i + 1]) : d;
};
const urlArg = (() => {
  const i = args.indexOf('--url');
  return i >= 0 ? args[i + 1] : null;
})();
const PAIRS = opt('pairs', 100);
const SECONDS = opt('seconds', 40);
/** Thresholds a healthy server meets (ms / MB). */
/** Windows timers tick every ~15.6 ms, so a local server shows that much 'lag' even idle. */
const TIMER_FLOOR = process.platform === 'win32' && !urlArg ? 16 : 0;
const LIMITS = { lagP99: 50 + TIMER_FLOOR, matchStartMs: 15_000, rssMB: 400 };
const TICK_MS = 1000 / 60;
const LIVE_HOST = 'kafatenisi.2-28-30-229.sslip.io';

if (urlArg?.includes(LIVE_HOST)) {
  console.error('Refusing to load-test the live server: test players would enter the real rankings.');
  process.exit(2);
}

const ROOT = path.resolve(import.meta.dirname, '..');
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Starts a throw-away server in its own process; resolves with its ws URL. */
async function startLocalServer(): Promise<{ url: string; http: string; proc: ChildProcess; dir: string }> {
  const dir = mkdtempSync(path.join(tmpdir(), 'kt-load-'));
  const port = 39000 + Math.floor(Math.random() * 900);
  const proc = spawn(process.execPath, [...(process.env.KT_PROF ? ['--cpu-prof', '--cpu-prof-dir', process.env.KT_PROF] : []), '--import', './tools/ts-resolve.mjs', 'server/src/main.ts'], {
    cwd: ROOT,
    env: { ...process.env, PORT: String(port), DB_FILE: path.join(dir, 'load.db'), RESIDENT_BOTS: '0', NEWBIES: '0', STOP_ON_STDIN: '1' },
    stdio: ['pipe', 'pipe', 'inherit'],
  });
  await new Promise<void>((resolve, reject) => {
    const to = setTimeout(() => reject(new Error('server did not start')), 20_000);
    proc.stdout!.on('data', (b: Buffer) => {
      if (b.toString().includes('server (')) {
        clearTimeout(to);
        resolve();
      }
    });
    proc.on('exit', (c) => reject(new Error(`server exited (${c})`)));
  });
  return { url: `ws://127.0.0.1:${port}`, http: `http://127.0.0.1:${port}`, proc, dir };
}

interface Player {
  m: OnlineMatch;
  bot: Bot | null;
  log: OnlineStatus[];
  connectMs: number;
  startMs: number;
  started: boolean;
  stalls: number;
}

async function main(): Promise<void> {
  const local = urlArg ? null : await startLocalServer();
  const url = urlArg ?? local!.url;
  const httpBase = local ? local.http : url.replace(/^ws/, 'http');
  console.log(`load test: ${PAIRS * 2} players, ${SECONDS}s of play, server ${url}`);

  // Health sampler (the server's own view of its lag and memory).
  const samples: { lagP99: number; lagMax: number; rssMB: number; connected: number; desyncs: number }[] = [];
  let sampling = true;
  const sampler = (async () => {
    while (sampling) {
      try {
        const h = (await (await fetch(`${httpBase}/health`)).json()) as (typeof samples)[number];
        samples.push(h);
      } catch {
        samples.push({ lagP99: -1, lagMax: -1, rssMB: -1, connected: -1, desyncs: -1 });
      }
      await sleep(2000);
    }
  })();

  // Connect everyone (in small waves, like a busy evening).
  const players: Player[] = [];
  const t0 = Date.now();
  for (let i = 0; i < PAIRS * 2; i++) {
    const p: Player = { m: null as unknown as OnlineMatch, bot: null, log: [], connectMs: -1, startMs: -1, started: false, stalls: 0 };
    p.m = new OnlineMatch({
      onStatus: (s) => p.log.push(s),
      onMatchStart: () => {
        p.started = true;
        p.startMs = Date.now() - t0;
        p.bot = new Bot(p.m.seat, BotLevels.hard, 1000 + i);
      },
    });
    players.push(p);
    const c0 = Date.now();
    p.m
      .connect(url, { name: `Load${i}`, trophies: 100 + (i % 50) * 10, look: i % 8, lvl: 1 + (i % 10) })
      .then(() => (p.connectMs = Date.now() - c0))
      .catch(() => p.log.push('failed'));
    if (i % 20 === 19) await sleep(100);
  }

  // Play: every client advances one tick per 1/60 s, like a phone.
  const end = Date.now() + SECONDS * 1000 + LIMITS.matchStartMs;
  let worstFrame = 0;
  while (Date.now() < end) {
    const f0 = Date.now();
    for (const p of players) {
      if (!p.started || !p.m.session || !p.bot) continue;
      if (!p.m.advance(p.bot.think(p.m.state))) p.stalls++;
    }
    worstFrame = Math.max(worstFrame, Date.now() - f0);
    await sleep(Math.max(0, TICK_MS - (Date.now() - f0)));
  }
  sampling = false;
  await sampler;

  // Report.
  const started = players.filter((p) => p.started);
  const failed = players.filter((p) => p.log.includes('failed') || p.log.includes('disconnected'));
  const desyncs = players.filter((p) => p.log.includes('desync')).length;
  const pct = (xs: number[], q: number) => (xs.length ? xs.sort((a, b) => a - b)[Math.min(xs.length - 1, Math.floor(xs.length * q))] : -1);
  const startTimes = started.map((p) => p.startMs);
  // The first sample covers the server's own start-up; leave it out.
  const good = samples.slice(1).filter((s) => s.lagP99 >= 0);
  const report = {
    players: players.length,
    matched: started.length,
    failedToConnect: failed.length,
    desyncs,
    matchStartP50ms: pct([...startTimes], 0.5),
    matchStartP95ms: pct([...startTimes], 0.95),
    serverLagP99ms: Math.max(...good.map((s) => s.lagP99), 0),
    serverLagMaxMs: Math.max(...good.map((s) => s.lagMax), 0),
    serverRssPeakMB: Math.max(...good.map((s) => s.rssMB), 0),
    healthMisses: samples.filter((s) => s.lagP99 < 0).length,
    lagSeries: good.map((s) => s.lagP99).join(' '),
    clientWorstFrameMs: worstFrame,
    stalledTicks: players.reduce((a, p) => a + p.stalls, 0),
  };
  console.table(report);

  const checks: [string, boolean][] = [
    ['everyone matched', started.length === players.length],
    ['no connection failures', failed.length === 0],
    ['no desync', desyncs === 0],
    [`match start p95 < ${LIMITS.matchStartMs} ms`, report.matchStartP95ms >= 0 && report.matchStartP95ms < LIMITS.matchStartMs],
    [`server lag p99 < ${LIMITS.lagP99} ms`, report.serverLagP99ms < LIMITS.lagP99],
    [`server memory < ${LIMITS.rssMB} MB`, report.serverRssPeakMB < LIMITS.rssMB],
    ['health always answered', report.healthMisses === 0],
  ];
  for (const [name, ok] of checks) console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}`);
  if (worstFrame > 100) console.log(`note: this machine's client loop peaked at ${worstFrame} ms; with that many simulated players the test PC itself may be the bottleneck`);

  for (const p of players) p.m.close();
  if (local) {
    // A clean stop (not a kill) so a --cpu-prof profile gets written.
    local.proc.stdin!.write('stop\n');
    await new Promise((r) => {
      local.proc.once('exit', r);
      setTimeout(r, 5000);
    });
    local.proc.kill();
    rmSync(local.dir, { recursive: true, force: true });
  }
  process.exit(checks.every(([, ok]) => ok) ? 0 : 1);
}

void main();
