import assert from 'node:assert/strict';
import { test } from 'node:test';
import { OnlineMatch, type OnlineStatus } from '../client/assets/scripts/net/online';
import type { Region, ServerMsg } from '../client/assets/scripts/net/protocol';
import { Bot, BotLevels } from '../client/assets/scripts/sim/bot';
import { Phase, S_PHASE, S_WINNER } from '../client/assets/scripts/sim/state';
import { ANY_MS, WIDEN_MS, createLobby, type LobbyPlayer } from '../server/src/lobby';
import { Ranking, WIN_POINTS } from '../server/src/ranking';
import { startServer } from '../server/src/server';
import { signTicket, verifyTicket } from '../server/src/ticket';

async function until(pred: () => boolean, ms = 5000): Promise<void> {
  const end = Date.now() + ms;
  while (!pred()) {
    if (Date.now() > end) throw new Error('timeout');
    await new Promise((r) => setTimeout(r, 3));
  }
}

const card = (name: string) => ({ name, trophies: 0, look: 1, lvl: 1, cc: 'tr' });
const ident = (n: number) => ({ id: (0x5000 + n).toString(16).padStart(16, '0'), token: 'cd'.repeat(16) + n.toString(16).padStart(4, '0') });

test('tickets: a valid one verifies, a forged or expired one does not', () => {
  const body = { m: 'abc', s: 1, mode: '1v1' as const, friendly: false, seed: 7, players: [card('A'), card('B')], exp: Date.now() + 1000 };
  const t = signTicket('secret', body);
  assert.equal(verifyTicket('secret', t)?.s, 1);
  assert.equal(verifyTicket('other', t), null);
  const [data, sig] = t.split('.');
  const forged = Buffer.from(JSON.stringify({ ...body, s: 0 })).toString('base64url');
  assert.equal(verifyTicket('secret', `${forged}.${sig}`), null);
  assert.equal(verifyTicket('secret', `${data}.${sig}`, Date.now() + 5000), null, 'expired');
});

test('central and a separate relay: match on the relay, results and forfeits rated by central', async () => {
  const secret = 'test-secret-0123456789';
  const regions: Region[] = [{ id: 'eu', url: '' }];
  const central = await startServer(0, () => {}, { role: 'central', regions, secret });
  const relay = await startServer(0, () => {}, { role: 'relay', secret, centralUrl: `http://127.0.0.1:${central.port}` });
  regions[0].url = `ws://127.0.0.1:${relay.port}`;
  try {
    const url = `ws://127.0.0.1:${central.port}`;
    const mk = () => {
      const log: OnlineStatus[] = [];
      let started = false;
      let trophies = -1;
      const m = new OnlineMatch({ onStatus: (s) => log.push(s), onMatchStart: () => (started = true), onTrophies: (t) => (trophies = t) });
      return { m, log, started: () => started, trophies: () => trophies };
    };
    const a = mk();
    const b = mk();
    await a.m.connect(url, card('A'), { queue: '1v1' }, ident(1));
    await b.m.connect(url, card('B'), { queue: '1v1' }, ident(2));
    await until(() => a.started() && b.started());
    assert.notEqual(a.m.relay, a.m.net, 'the match runs on its own relay connection');

    const botA = new Bot(a.m.seat, BotLevels.hard, 3);
    const botB = new Bot(b.m.seat, BotLevels.hard, 4);
    const TICKS = 600;
    while (a.m.session!.tick < TICKS || b.m.session!.tick < TICKS) {
      if (a.m.session!.tick < TICKS) a.m.advance(botA.think(a.m.state));
      if (b.m.session!.tick < TICKS) b.m.advance(botB.think(b.m.state));
      await new Promise<void>((r) => setImmediate(r));
    }
    await until(() => a.m.session!.lastConfirmedTick() >= TICKS && b.m.session!.lastConfirmedTick() >= TICKS);
    assert.equal(a.m.session!.confirmedChecksum(TICKS - 5), b.m.session!.confirmedChecksum(TICKS - 5));
    assert.equal(relay.stats.desyncs, 0);
    assert.ok(relay.stats.relayed >= TICKS * 2 - 10);
    assert.equal(central.stats.relayed, 0, 'central relays nothing');

    // A leaves mid-match: B is told by the relay, central rates the forfeit.
    a.m.close();
    await until(() => b.log.includes('opponentLeft'));
    await until(() => b.trophies() === WIN_POINTS);
    b.m.close();
  } finally {
    await relay.close();
    await central.close();
  }
});

test('a relay refuses a socket without a valid ticket', async () => {
  const relay = await startServer(0, () => {}, { role: 'relay', secret: 's1', centralUrl: 'http://127.0.0.1:1' });
  try {
    const ws = new WebSocket(`ws://127.0.0.1:${relay.port}`);
    const got: ServerMsg[] = [];
    ws.onmessage = (ev) => got.push(JSON.parse(String(ev.data)));
    await new Promise((r) => (ws.onopen = r));
    ws.send(JSON.stringify({ t: 'hello', v: 3 }));
    const forged = signTicket('wrong', { m: 'x', s: 0, mode: '1v1', friendly: false, seed: 1, players: [card('A'), card('B')], exp: Date.now() + 10_000 });
    ws.send(JSON.stringify({ t: 'join', ticket: forged }));
    await until(() => got.some((m) => m.t === 'error'));
    assert.deepEqual(
      got.find((m) => m.t === 'error'),
      { t: 'error', code: 'ticket' },
    );
    ws.close();
  } finally {
    await relay.close();
  }
});

// ------------------------------------------------------------ region choice

function lobbyWith(regions: Region[], botAfter: [number, number] | null = null) {
  let now = 1_000_000;
  const ranking = new Ranking(':memory:');
  const lobby = createLobby({ regions, secret: 's', ranking, log: () => {}, clock: () => now, botAfter });
  const player = (pings: Record<string, number>) => {
    const inbox: ServerMsg[] = [];
    const p: LobbyPlayer = lobby.newPlayer((m) => inbox.push(m), () => true);
    lobby.onMessage(p, { t: 'queue', mode: '1v1', name: 'P', pings });
    return { p, inbox, assigned: () => inbox.find((m) => m.t === 'assign') as Extract<ServerMsg, { t: 'assign' }> | undefined, bot: () => inbox.find((m) => m.t === 'bot') as Extract<ServerMsg, { t: 'bot' }> | undefined };
  };
  return {
    player,
    advance: (ms: number) => {
      now += ms;
      lobby.tick();
    },
    close: () => {
      lobby.close();
      ranking.close();
    },
  };
}

const REGIONS: Region[] = [
  { id: 'eu', url: 'wss://eu.example' },
  { id: 'us', url: 'wss://us.example' },
  { id: 'asia', url: 'wss://asia.example' },
];

test('players in the same region are matched at once, on that region', () => {
  const l = lobbyWith(REGIONS);
  const a = l.player({ eu: 180, us: 30, asia: 250 });
  const b = l.player({ eu: 160, us: 45, asia: 240 });
  assert.equal(a.assigned()?.url, 'wss://us.example');
  assert.equal(b.assigned()?.url, 'wss://us.example');
  l.close();
});

test('far apart players wait for their own region first, then meet in the fairest one', () => {
  const l = lobbyWith(REGIONS);
  const tr = l.player({ eu: 50, us: 170, asia: 260 });
  const ny = l.player({ eu: 95, us: 25, asia: 230 });
  assert.equal(tr.assigned(), undefined, 'no instant cross-region match');
  l.advance(WIDEN_MS - 1000);
  assert.equal(tr.assigned(), undefined);
  l.advance(2000);
  // Worst ping: eu 95, us 170 -> eu.
  assert.equal(tr.assigned()?.url, 'wss://eu.example');
  assert.equal(ny.assigned()?.url, 'wss://eu.example');
  l.close();
});

test('a newcomer from the home region beats a long-waiting far player', () => {
  const l = lobbyWith(REGIONS);
  const tokyo = l.player({ eu: 260, us: 150, asia: 30 });
  const berlin = l.player({ eu: 20, us: 110, asia: 240 });
  l.advance(3000);
  const paris = l.player({ eu: 25, us: 100, asia: 250 });
  assert.equal(berlin.assigned()?.url, 'wss://eu.example');
  assert.equal(paris.assigned()?.url, 'wss://eu.example');
  assert.equal(tokyo.assigned(), undefined);
  l.close();
});

test('very bad pairs (worst ping above the limit) wait longer, but never forever', () => {
  const l = lobbyWith(REGIONS);
  const a = l.player({ eu: 30, us: 250, asia: 300 });
  const b = l.player({ eu: 300, us: 260, asia: 25 });
  l.advance(WIDEN_MS + 1000);
  assert.equal(a.assigned(), undefined, 'worst ping 250 is too much at first');
  l.advance(ANY_MS);
  assert.equal(a.assigned()?.url, 'wss://us.example');
  assert.equal(b.assigned()?.url, 'wss://us.example');
  l.close();
});

test('quick chat: an emote reaches the other player with the sender seat, floods are dropped', async () => {
  const server = await startServer(0);
  try {
    const url = `ws://127.0.0.1:${server.port}`;
    const got: [number, number][] = [];
    let sa = false;
    let sb = false;
    const a = new OnlineMatch({ onStatus: () => {}, onMatchStart: () => (sa = true) });
    const b = new OnlineMatch({ onStatus: () => {}, onMatchStart: () => (sb = true), onEmote: (seat, e) => got.push([seat, e]) });
    await a.connect(url, card('A'));
    await b.connect(url, card('B'));
    await until(() => sa && sb);
    a.sendEmote(3);
    a.sendEmote(4); // too soon: dropped
    await until(() => got.length === 1);
    await new Promise((r) => setTimeout(r, 100));
    assert.deepEqual(got, [[a.seat, 3]]);
    a.close();
    b.close();
  } finally {
    await server.close();
  }
});

// ------------------------------------------------------------ filler matches

test('nobody found in time: a filler match whose opponent looks like a player', () => {
  const l = lobbyWith(REGIONS, [8000, 8000]);
  const a = l.player({ eu: 30 });
  l.advance(5000);
  assert.equal(a.bot(), undefined, 'people first');
  l.advance(4000);
  const b = a.bot();
  assert.ok(b, 'a filler match after the wait');
  assert.equal(b.players.length, 2);
  assert.equal(b.players[b.seat].name, 'P');
  const opp = b.players[b.seat ^ 1];
  assert.ok(opp.name.length >= 2 && opp.name.length <= 16 && opp.name !== 'P');
  assert.match(opp.cc ?? '', /^[a-z]{2}$/);
  assert.ok(b.skill >= 8 && b.skill <= 92);
  l.close();
});

test('two people still meet each other before any filler match', () => {
  const l = lobbyWith(REGIONS, [8000, 8000]);
  const a = l.player({ eu: 30 });
  l.advance(4000);
  const b = l.player({ eu: 40 });
  assert.ok(a.assigned() && b.assigned());
  l.advance(10_000);
  assert.equal(a.bot(), undefined);
  l.close();
});

test('a filler match plays on the phone like any match and is rated by the report', async () => {
  const server = await startServer(0, () => {}, { botAfter: [0, 0], minBotMatchMs: 0 });
  try {
    let started = false;
    let trophies = -1;
    const log: OnlineStatus[] = [];
    const m = new OnlineMatch({ onStatus: (s) => log.push(s), onMatchStart: () => (started = true), onTrophies: (t) => (trophies = t) });
    await m.connect(`ws://127.0.0.1:${server.port}`, card('Solo'), { queue: '1v1' }, ident(9));
    await until(() => started, 6000);
    assert.ok(m.ghost);
    assert.notEqual(m.opponent.name, 'Solo');
    const me = new Bot(m.seat, BotLevels.hard, 5);
    let guard = 0;
    while (m.state[S_PHASE] !== Phase.END && guard++ < 20_000) m.advance(me.think(m.state));
    assert.equal(m.state[S_PHASE], Phase.END, 'the match ends');
    const w = m.state[S_WINNER];
    m.reportResult(w);
    if (w === (m.seat & 1)) await until(() => trophies === WIN_POINTS);
    else {
      await new Promise((r) => setTimeout(r, 200));
      assert.equal(trophies, 0, 'a loss at 0 trophies stays 0');
    }
    assert.ok(!log.includes('disconnected'));
    m.close();
  } finally {
    await server.close();
  }
});
