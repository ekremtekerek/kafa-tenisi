import { randomBytes, randomInt } from 'node:crypto';
import type { BoardPeriod, CardMsg, MatchMode, Pings, PlayerCard, Region, RoomKind, ServerMsg } from '../../client/assets/scripts/net/protocol';
import { type Ranking, offensiveName } from './ranking';
import { signTicket } from './ticket';
import { fakeCard, fakeCountry, nickname, rng } from '../../client/assets/scripts/net/fakes';

/**
 * Central server: matchmaking (1v1, 2v2, private rooms), region choice and
 * rankings. Matches themselves run on regional relays (relay.ts); the lobby
 * hands each player a signed ticket for the relay closest to everyone.
 *
 * Region choice: each client measures its round trip to every region and sends
 * the numbers with its request. Players are first matched inside their own
 * best region; after WIDEN_MS anyone acceptable (worst ping <= WIDE_MAX_PING)
 * may be matched, after ANY_MS anyone at all, so nobody waits forever at quiet
 * hours.
 */

export const WIDEN_MS = 5_000;
export const ANY_MS = 9_000;
/** Nobody found within this (random) wait: a filler match against computer players. */
export const BOT_AFTER_MS: [number, number] = [8_000, 13_000];
/** A filler match shorter than this cannot be won (a 2-minute match; 7 points take longer). */
export const MIN_BOT_MATCH_MS = 25_000;
/** A filler match never reported is lost after this. */
const BOT_REPORT_MS = 15 * 60_000;
/** A new player's first matches are against gentle computer opponents, found quickly. */
export const NEWBIE_GAMES = 5;
const NEWBIE_WAIT_MS: [number, number] = [3_000, 6_000];
/** Chance that a filler opponent is one of the resident bots from the boards. */
const RESIDENT_CHANCE = 0.35;

/**
 * Computer skill (0..92) after the newbie matches. Measured with tools/bot-balance.ts:
 * a weak beginner wins about half its matches at 8-10, an easy-level player at ~30,
 * a solid one at ~70. `form` is the last results, oldest first ("WLL"); `r` is 0..1 noise.
 */
export function fillerSkill(trophies: number, rec: { games: number; wins: number }, form: string, r: number): number {
  let sk = 10 + Math.min(62, Math.sqrt(Math.max(0, trophies)) * 1.5);
  // Win rate (games/wins can disagree on old rows: clamp). Losing players get
  // gentler opponents at once; a winning record raises the bar only once it is solid.
  if (rec.games >= NEWBIE_GAMES) {
    const wr = Math.min(1, rec.wins / rec.games);
    const adj = Math.max(-24, Math.min(8, (wr - 0.5) * 60));
    sk += adj < 0 ? adj : adj * Math.min(1, rec.games / 20);
  }
  if (form.endsWith('LLL')) sk -= 16;
  else if (form.endsWith('LL')) sk -= 10;
  else if (form.endsWith('L')) sk -= 3;
  else if (form.endsWith('WWW')) sk += 10;
  else if (form.endsWith('WW')) sk += 4;
  sk += (r - 0.5) * 10;
  // Ramp up after the newbie matches instead of a jump: at most 20 at 5 games, 40 at 15.
  sk = Math.min(sk, 10 + Math.max(rec.games, NEWBIE_GAMES) * 2);
  return Math.round(Math.max(0, Math.min(92, sk)));
}
export const WIDE_MAX_PING = 220;
/** A ticket must be used within this long. */
const TICKET_MS = 60_000;

/** What the lobby keeps per socket. */
export interface LobbyPlayer {
  send(m: ServerMsg): void;
  isOpen(): boolean;
  card: PlayerCard;
  /** Signed-in ranking id (null = not signed in, never rated). */
  id: string | null;
  pings: Pings;
  room: Room | null;
  /** Friendly rooms: 0 left team, 1 right team. */
  team: 0 | 1;
  match: CentralMatch | null;
  /** Transfer-code attempts on this connection. */
  redeemTries?: number;
  /** Reports sent on this connection (capped). */
  reports?: number;
}

export interface CentralMatch {
  readonly id: string;
  readonly mode: MatchMode;
  readonly friendly: boolean;
  readonly region: string;
  /** By seat; null = a computer player. */
  readonly players: (LobbyPlayer | null)[];
  /** Ranking ids by seat, kept after players leave. */
  readonly ids: (string | null)[];
  /** seat -> winning team that seat reported at the end. */
  readonly reports: Map<number, number>;
  rated: boolean;
  desynced: boolean;
  ended: boolean;
  /** Resident bots (ranking ids) playing computer seats: their boards move too. */
  readonly residents: Map<number, string>;
  /** Filler match played on one phone: the human's seat and when it began. */
  bot?: { seat: number; at: number };
}

export interface Room {
  readonly code: string;
  readonly kind: RoomKind;
  /** In join order; members[0] is the host. */
  readonly members: LobbyPlayer[];
  /** A party waiting in the 2v2 queue. */
  queued: boolean;
}

interface Waiting {
  readonly players: LobbyPlayer[];
  readonly since: number;
  /** When a filler match starts if no people were found (Infinity = never). */
  readonly botAt: number;
  /** A new player (first matches): only computer opponents. */
  readonly newbie?: boolean;
}

export interface LobbyStats {
  queued: number;
  rooms: number;
  assigned: number;
  bots: number;
}

export interface LobbyOptions {
  regions: Region[];
  secret: string;
  ranking: Ranking;
  log: (m: string) => void;
  clock?: () => number;
  /** Filler matches after a random wait in this range (ms); null = people only. */
  botAfter?: [number, number] | null;
  /** Shortest filler match that counts (tests shorten it). */
  minBotMatchMs?: number;
  /** Resident bots on the boards (0 = none) and how often they play (ms per round). */
  residentBots?: number;
  residentEveryMs?: number;
  /** New players (first NEWBIE_GAMES) meet only gentle computer opponents. */
  newbies?: boolean;
}

const ROOM_SIZE: Record<RoomKind, number> = { party: 2, friendly: 4 };
/** Largest cloud save accepted (the profile is a few KB). */
const MAX_SAVE = 200_000;
const NO_PING = 9999;

export function createLobby(opts: LobbyOptions) {
  const { regions, secret, ranking, log } = opts;
  const clock = opts.clock ?? Date.now;
  const botAfter = opts.botAfter === undefined ? BOT_AFTER_MS : opts.botAfter;
  const botAt = (now: number) => (botAfter ? now + botAfter[0] + Math.random() * (botAfter[1] - botAfter[0]) : Infinity);
  /** Recent results per ranking id ('W'/'L', newest last): filler opponents adapt to them. */
  const recent = new Map<string, string>();
  let redeemWindow = 0;
  let redeemFails = 0;
  const residentEvery = opts.residentBots ? (opts.residentEveryMs ?? 20 * 60_000) : 0;
  let lastResidentRun = clock();
  if (opts.residentBots) {
    const made = ranking.ensureBots(opts.residentBots, (i) => residentProfile(i));
    // New residents catch up on the month so far, as if they had been playing.
    if (made > 0) {
      const d = new Date(clock());
      const rounds = Math.min(2500, Math.round((clock() - Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1)) / (20 * 60_000)));
      for (let i = 0; i < rounds; i++) ranking.simulateBots();
    }
  }
  const stats: LobbyStats = { queued: 0, rooms: 0, assigned: 0, bots: 0 };
  const byId = new Map<string, CentralMatch>();
  const rooms = new Map<string, Room>();
  let waiting1v1: Waiting[] = [];
  let waiting2v2: Waiting[] = [];

  // ------------------------------------------------------------ regions

  const pingOf = (p: LobbyPlayer, r: string) => {
    const v = p.pings[r];
    if (Number.isFinite(v)) return v;
    // A client that measured nothing (one region, or an old build) fits anywhere.
    return Object.keys(p.pings).length ? NO_PING : 0;
  };

  /** The region where the worst player ping is lowest (ties: listed order). */
  const bestRegion = (ps: LobbyPlayer[]): { id: string; cost: number } => {
    let best = { id: regions[0].id, cost: Infinity };
    for (const r of regions) {
      const cost = Math.max(...ps.map((p) => pingOf(p, r.id)));
      if (cost < best.cost) best = { id: r.id, cost };
    }
    return best;
  };

  const sanitizePings = (v: unknown): Pings => {
    const out: Pings = {};
    if (!v || typeof v !== 'object') return out;
    for (const r of regions) {
      const x = (v as Record<string, unknown>)[r.id];
      if (typeof x === 'number' && Number.isFinite(x)) out[r.id] = Math.max(0, Math.min(NO_PING, Math.round(x)));
    }
    return out;
  };

  // ------------------------------------------------------------ matches

  /** Computer seats of a match: their cards, resident bot ids, who drives them, how well they play. */
  interface Computers {
    cards: Map<number, PlayerCard>;
    residents: Map<number, string>;
    driver: number;
    skill: number;
  }

  const newMatch = (mode: MatchMode, bySeat: (LobbyPlayer | null)[], friendly: boolean, region: string, residents = new Map<number, string>()): CentralMatch => {
    const m: CentralMatch = { id: randomBytes(6).toString('hex'), mode, friendly, region, players: bySeat, ids: bySeat.map((p) => p?.id ?? null), reports: new Map(), rated: false, desynced: false, ended: false, residents };
    byId.set(m.id, m);
    setTimeout(() => byId.delete(m.id), 60 * 60_000).unref?.();
    for (const p of bySeat) if (p) p.match = m;
    return m;
  };

  const humans = (m: CentralMatch) => m.players.filter((p): p is LobbyPlayer => !!p);

  /** Starts a match on the best relay; computer seats (party vs bots) are driven by one of the players. */
  const startMatch = (mode: MatchMode, bySeat: (LobbyPlayer | null)[], friendly = false, comp?: Computers) => {
    const people = bySeat.filter((p): p is LobbyPlayer => !!p);
    const region = bestRegion(people).id;
    const m = newMatch(mode, bySeat, friendly, region, comp?.residents);
    const seed = randomInt(0x7fffffff);
    const players = bySeat.map((p, s) => p?.card ?? comp!.cards.get(s)!);
    const url = regions.find((r) => r.id === region)!.url;
    const exp = clock() + TICKET_MS;
    const bots = comp ? bySeat.flatMap((p, s) => (p ? [] : [s])) : undefined;
    stats.assigned++;
    bySeat.forEach((p, s) => {
      if (!p) return;
      const ticket = signTicket(secret, { m: m.id, s, mode, friendly, seed, players, exp, ...(comp ? { bots, driver: comp.driver, skill: comp.skill } : {}) });
      p.send({ t: 'assign', url, ticket, matchId: m.id });
    });
    log(`match ${m.id} (${mode}${friendly ? ', friendly' : ''}${comp ? ', vs computer' : ''}) assigned to ${region}`);
  };

  const finish = (m: CentralMatch) => {
    m.ended = true;
    for (const p of m.players) if (p && p.match === m) p.match = null;
  };

  /** Everyone who counts on a team: signed-in people and resident bots. */
  const teamIds = (m: CentralMatch, team: number, except = -1) => {
    const out: string[] = [];
    m.ids.forEach((id, s) => {
      if (id && (s & 1) === team && s !== except) out.push(id);
    });
    m.residents.forEach((id, s) => {
      if ((s & 1) === team) out.push(id);
    });
    return out;
  };

  /** Rates a match once (winners/losers by team), then tells everyone still online their trophies. */
  const rate = (m: CentralMatch, win: string[], lose: string[], skip?: LobbyPlayer | null) => {
    m.rated = true;
    for (const [ids, r] of [[win, 'W'], [lose, 'L']] as const) for (const id of ids) recent.set(id, ((recent.get(id) ?? '') + r).slice(-5));
    if (recent.size > 100_000) recent.clear();
    const now = ranking.record(win, lose);
    for (const p of m.players) if (p && p !== skip && p.id && now.has(p.id) && p.isOpen()) p.send({ t: 'rated', trophies: now.get(p.id)! });
  };

  /** End-of-match reports: rated when every report agrees and every team with people reported. */
  const onResult = (p: LobbyPlayer, matchId: string, winner: unknown) => {
    const m = byId.get(matchId);
    if (!m || (winner !== 0 && winner !== 1)) return;
    if (m.bot) return botResult(m, p, winner);
    let seat = m.players.indexOf(p);
    // Reported over a new connection (the old one dropped): find the seat by ranking id.
    if (seat < 0 && p.id) seat = m.ids.indexOf(p.id);
    if (seat < 0 || m.reports.has(seat)) return;
    m.reports.set(seat, winner);
    const teams = new Set([...m.reports.keys()].map((st) => st & 1));
    const needed = new Set(humans(m).map((h) => m.players.indexOf(h) & 1));
    const winners = new Set(m.reports.values());
    if ([...needed].every((t) => teams.has(t)) && winners.size === 1 && !m.rated && !m.friendly && !m.desynced) {
      rate(m, teamIds(m, winner), teamIds(m, 1 - winner));
      log(`match ${m.id} rated: team ${winner} won`);
    }
  };

  // ------------------------------------------------------------ filler matches

  /**
   * Bot skill 0..100 for this player, aiming at roughly even matches: grows with
   * trophies, follows the player's own win rate (a player who keeps losing meets
   * gentle opponents again), eases off after a losing run, hardens after a winning one.
   * Below 12 the computer also lets the player come back in the match (ghost.ts).
   */
  const skillFor = (p: LobbyPlayer) => {
    // First matches: rookies who ease off when ahead (the player should feel good).
    if (isNewbie(p)) return Math.floor(gamesOf(p) / 2);
    return fillerSkill(p.card.trophies, p.id ? ranking.results(p.id) : { games: 0, wins: 0 }, p.id ? (recent.get(p.id) ?? '') : '', Math.random());
  };

  /**
   * Cards for computer seats near \`me\`. With \`residentOk\`, one of them may be a
   * resident bot from the boards (same name and trophies as listed there).
   */
  const computerCards = (me: LobbyPlayer, seats: number[], seed: number, residentOk: boolean) => {
    const r = rng(seed ^ 0x5bd1e995);
    const cards = new Map<number, PlayerCard>();
    const residents = new Map<number, string>();
    for (const s of seats) {
      let c = fakeCard(me.card, r);
      if (residentOk && residents.size === 0 && Math.random() < RESIDENT_CHANCE) {
        const b = ranking.botNear(me.card.trophies);
        if (b) {
          c = { ...c, name: b.name, cc: b.cc, look: b.look, trophies: b.trophies };
          residents.set(s, b.id);
        }
      }
      cards.set(s, c);
    }
    return { cards, residents };
  };

  /** One person against computer players, simulated on their phone. */
  const startBotMatch = (mode: MatchMode, p: LobbyPlayer) => {
    const n = mode === '2v2' ? 4 : 2;
    const seat = randomInt(n);
    const seed = randomInt(0x7fffffff);
    const others = Array.from({ length: n }, (_, s) => s).filter((s) => s !== seat);
    // Only opponents can be resident bots (a mate from the boards would be odd).
    const opp = computerCards(p, others.filter((s) => (s & 1) !== (seat & 1)), seed, true);
    const mates = computerCards(p, others.filter((s) => (s & 1) === (seat & 1)), seed ^ 7, false);
    const bySeat = Array.from({ length: n }, (_, s) => (s === seat ? p : null));
    const m = newMatch(mode, bySeat, false, '', opp.residents);
    m.bot = { seat, at: clock() };
    const players = Array.from({ length: n }, (_, s) => (s === seat ? p.card : (opp.cards.get(s) ?? mates.cards.get(s))!));
    stats.bots++;
    // Never reported (app killed mid-match): counted as a loss, like leaving.
    setTimeout(() => {
      if (!m.rated) rate(m, teamIds(m, 1 - (seat & 1)), teamIds(m, seat & 1));
      finish(m);
      byId.delete(m.id);
    }, BOT_REPORT_MS).unref?.();
    const skill = skillFor(p);
    p.send({ t: 'bot', matchId: m.id, seat, seed, mode, players, skill });
    log(`match ${m.id} (${mode}) filler, skill ${skill}${m.residents.size ? ', resident' : ''}`);
  };

  /** A party of two against two computer players, on a relay; the host's phone drives them. */
  const startPartyBotMatch = (unit: LobbyPlayer[]) => {
    const team = randomInt(2);
    const bySeat: (LobbyPlayer | null)[] = [null, null, null, null];
    bySeat[team] = unit[0];
    bySeat[team + 2] = unit[1];
    const botSeats = [1 - team, 3 - team];
    const best = unit[0].card.trophies >= unit[1].card.trophies ? unit[0] : unit[1];
    const { cards, residents } = computerCards(best, botSeats, randomInt(0x7fffffff), true);
    const skill = Math.round((skillFor(unit[0]) + skillFor(unit[1])) / 2);
    for (const p of unit) if (p.room) p.room.queued = false;
    stats.bots++;
    startMatch('2v2', bySeat, false, { cards, residents, driver: team, skill });
  };

  /** The human's own report decides a filler match (it cannot end before MIN_BOT_MATCH_MS). */
  const botResult = (m: CentralMatch, p: LobbyPlayer, winner: number) => {
    const seat = m.bot!.seat;
    const id = m.ids[seat];
    if (m.rated || (p !== m.players[seat] && (!p.id || p.id !== id))) return;
    if (clock() - m.bot!.at < (opts.minBotMatchMs ?? MIN_BOT_MATCH_MS)) return;
    rate(m, teamIds(m, winner), teamIds(m, 1 - winner));
    finish(m);
  };

  /** Quitting a filler match before its end is a loss, as against people. */
  const quitBot = (p: LobbyPlayer) => {
    const m = p.match;
    if (!m?.bot || m.rated) return;
    const team = m.bot.seat & 1;
    rate(m, teamIds(m, 1 - team), teamIds(m, team));
    finish(m);
  };

  /** From the relay. */
  const relayEvents = {
    /** Leaving a running match before anyone reported an end forfeits it; a 2v2 mate is spared. */
    left(matchId: string, seat: number) {
      const m = byId.get(matchId);
      if (!m || !Number.isInteger(seat) || seat < 0 || seat >= m.ids.length) return;
      if (m.reports.size === 0 && !m.rated && !m.friendly && !m.desynced) {
        const leaverId = m.ids[seat];
        // The leaver loses; their mate is spared.
        rate(m, teamIds(m, 1 - (seat & 1)), leaverId ? [leaverId] : [], m.players[seat]);
      }
      finish(m);
    },
    desync(matchId: string) {
      const m = byId.get(matchId);
      if (m) m.desynced = true;
    },
    noshow(matchId: string) {
      const m = byId.get(matchId);
      if (m) {
        m.rated = true; // never rated
        finish(m);
      }
    },
  };

  // ------------------------------------------------------------ queues

  const usable = (w: Waiting) => w.players.every((p) => p.isOpen() && !p.match);
  /** Waiting entries people can be matched with (new players get computer opponents). */
  const forPeople = (w: Waiting) => usable(w) && !w.newbie;
  const gamesOf = (p: LobbyPlayer) => (p.id ? ranking.games(p.id) : p.card.trophies > 0 ? NEWBIE_GAMES : 0);
  const isNewbie = (p: LobbyPlayer) => !!opts.newbies && gamesOf(p) < NEWBIE_GAMES;
  const newbieAt = (now: number) => (botAfter ? now + NEWBIE_WAIT_MS[0] + Math.random() * (NEWBIE_WAIT_MS[1] - NEWBIE_WAIT_MS[0]) : Infinity);

  /** Can these waiting entries play together now, and is their region good enough? */
  const acceptable = (ws: Waiting[], now: number) => {
    const ps = ws.flatMap((w) => w.players);
    const homes = new Set(ws.map((w) => bestRegion(w.players).id));
    if (homes.size === 1) return true;
    const oldest = Math.min(...ws.map((w) => now - w.since));
    if (oldest >= ANY_MS) return true;
    return oldest >= WIDEN_MS && bestRegion(ps).cost <= WIDE_MAX_PING;
  };

  const match1v1 = () => {
    const now = clock();
    waiting1v1 = waiting1v1.filter(usable);
    for (let i = 0; i < waiting1v1.length; i++) {
      for (let j = i + 1; j < waiting1v1.length; j++) {
        const a = waiting1v1[i];
        const b = waiting1v1[j];
        if (!forPeople(a) || !forPeople(b) || !acceptable([a, b], now)) continue;
        waiting1v1.splice(j, 1);
        waiting1v1.splice(i, 1);
        i--;
        // Random seats so nobody is always on the left.
        const [p, q] = [a.players[0], b.players[0]];
        startMatch('1v1', randomInt(2) === 1 ? [p, q] : [q, p]);
        break;
      }
    }
  };

  /** Builds teams from a pool (parties stay together, solos pair up); returns [teamA, teamB] or null. */
  const formTeams = (pool: Waiting[]): Waiting[][] | null => {
    const teams: Waiting[][] = [];
    let solo: Waiting | null = null;
    for (const u of pool) {
      if (u.players.length === 2) teams.push([u]);
      else if (solo) {
        teams.push([solo, u]);
        solo = null;
      } else solo = u;
      if (teams.length === 2) return teams;
    }
    return null;
  };

  const match2v2 = () => {
    const now = clock();
    waiting2v2 = waiting2v2.filter((u) => {
      if (usable(u)) return true;
      for (const p of u.players) if (p.room) p.room.queued = false;
      return false;
    });
    for (;;) {
      // Inside each region first, then everyone who has waited long enough.
      const pools = new Map<string, Waiting[]>();
      for (const u of waiting2v2.filter(forPeople)) {
        const home = bestRegion(u.players).id;
        pools.set(home, [...(pools.get(home) ?? []), u]);
      }
      const candidates = [...pools.values(), waiting2v2.filter((u) => forPeople(u) && now - u.since >= WIDEN_MS)];
      let teams: Waiting[][] | null = null;
      for (const pool of candidates) {
        const t = formTeams(pool);
        if (t && acceptable(t.flat(), now)) {
          teams = t;
          break;
        }
      }
      if (!teams) return;
      const used = new Set(teams.flat());
      waiting2v2 = waiting2v2.filter((u) => !used.has(u));
      const [ta, tb] = randomInt(2) === 1 ? [teams[1], teams[0]] : [teams[0], teams[1]];
      const a = ta.flatMap((u) => u.players);
      const b = tb.flatMap((u) => u.players);
      for (const p of [...a, ...b]) if (p.room) p.room.queued = false;
      startMatch('2v2', [a[0], b[0], a[1], b[1]]);
    }
  };

  const recount = () => {
    stats.queued = waiting1v1.length + waiting2v2.reduce((n, u) => n + u.players.length, 0);
  };

  const queue1v1 = (p: LobbyPlayer) => {
    if (!waiting1v1.some((w) => w.players[0] === p)) {
      const newbie = isNewbie(p) && !!botAfter;
      waiting1v1.push({ players: [p], since: clock(), botAt: newbie ? newbieAt(clock()) : botAt(clock()), newbie });
    }
    p.send({ t: 'queued' });
    match1v1();
    recount();
  };

  const queue2v2 = (unit: LobbyPlayer[]) => {
    if (waiting2v2.some((u) => u.players.some((p) => unit.includes(p)))) return;
    // Parties wait a little longer for people before computer opponents step in.
    const newbie = unit.length === 1 && isNewbie(unit[0]) && !!botAfter;
    waiting2v2.push({ players: unit, since: clock(), botAt: newbie ? newbieAt(clock()) : botAt(clock()) + (unit.length === 2 ? 4000 : 0), newbie });
    for (const p of unit) p.send({ t: 'queued' });
    match2v2();
    recount();
  };

  const leaveQueues = (p: LobbyPlayer) => {
    waiting1v1 = waiting1v1.filter((w) => w.players[0] !== p);
    const u = waiting2v2.find((x) => x.players.includes(p));
    if (u) {
      waiting2v2 = waiting2v2.filter((x) => x !== u);
      if (p.room) p.room.queued = false;
    }
    recount();
  };

  /** Widening is time based: look again every couple of seconds. */
  const tick = () => {
    if (waiting1v1.length > 1) match1v1();
    if (waiting2v2.length > 1) match2v2();
    const now = clock();
    for (const w of waiting1v1.filter((x) => now >= x.botAt && usable(x))) {
      waiting1v1 = waiting1v1.filter((x) => x !== w);
      startBotMatch('1v1', w.players[0]);
    }
    for (const w of waiting2v2.filter((x) => now >= x.botAt && usable(x))) {
      waiting2v2 = waiting2v2.filter((x) => x !== w);
      if (w.players.length === 2) startPartyBotMatch(w.players);
      else startBotMatch('2v2', w.players[0]);
    }
    if (residentEvery && now - lastResidentRun >= residentEvery) {
      lastResidentRun = now;
      ranking.simulateBots();
    }
    recount();
  };
  const timer = setInterval(tick, 2000);
  timer.unref?.();

  // ------------------------------------------------------------ rooms

  const roomState = (room: Room) => {
    room.members.forEach((p, i) =>
      p.send({ t: 'room', code: room.code, kind: room.kind, host: i === 0, you: i, members: room.members.map((m) => ({ card: m.card, team: m.team })) }),
    );
  };

  const newCode = () => {
    for (;;) {
      const c = String(randomInt(10000)).padStart(4, '0');
      if (!rooms.has(c)) return c;
    }
  };

  const leaveRoom = (p: LobbyPlayer) => {
    const room = p.room;
    if (!room) return;
    // A party in the queue leaves it as a whole.
    waiting2v2 = waiting2v2.filter((x) => !x.players.some((q) => room.members.includes(q)));
    recount();
    room.queued = false;
    room.members.splice(room.members.indexOf(p), 1);
    p.room = null;
    if (room.members.length === 0) {
      rooms.delete(room.code);
      stats.rooms--;
    } else roomState(room);
  };

  const createRoom = (p: LobbyPlayer, kind: RoomKind) => {
    leaveRoom(p);
    leaveQueues(p);
    const room: Room = { code: newCode(), kind, members: [p], queued: false };
    rooms.set(room.code, room);
    stats.rooms++;
    p.room = room;
    p.team = 0;
    roomState(room);
  };

  const joinRoom = (p: LobbyPlayer, code: string) => {
    const room = rooms.get(code);
    if (!room) return p.send({ t: 'roomError', code: 'notFound' });
    if (room.members.includes(p)) return roomState(room);
    if (room.members.length >= ROOM_SIZE[room.kind] || room.queued) return p.send({ t: 'roomError', code: 'full' });
    leaveRoom(p);
    leaveQueues(p);
    // Fill the smaller team.
    const left = room.members.filter((m) => m.team === 0).length;
    const right = room.members.length - left;
    p.team = room.kind === 'party' ? 0 : left <= right ? 0 : 1;
    room.members.push(p);
    p.room = room;
    roomState(room);
  };

  const switchTeam = (p: LobbyPlayer) => {
    const room = p.room;
    if (!room || room.kind !== 'friendly') return;
    const to = (1 - p.team) as 0 | 1;
    if (room.members.filter((m) => m.team === to).length >= 2) return p.send({ t: 'roomError', code: 'teams' });
    p.team = to;
    roomState(room);
  };

  const startRoom = (p: LobbyPlayer) => {
    const room = p.room;
    if (!room || room.members[0] !== p || room.queued) return;
    if (!room.members.every((m) => m.isOpen() && !m.match)) return;
    if (room.kind === 'party') {
      if (room.members.length !== 2) return p.send({ t: 'roomError', code: 'teams' });
      room.queued = true;
      queue2v2([...room.members]);
      return;
    }
    const left = room.members.filter((m) => m.team === 0);
    const right = room.members.filter((m) => m.team === 1);
    if (left.length !== 2 || right.length !== 2) return p.send({ t: 'roomError', code: 'teams' });
    startMatch('2v2', [left[0], right[0], left[1], right[1]], true);
  };

  // ------------------------------------------------------------ messages

  const newPlayer = (send: LobbyPlayer['send'], isOpen: () => boolean): LobbyPlayer => ({
    send,
    isOpen,
    card: { name: 'Player', trophies: 0, look: 0, lvl: 1 },
    id: null,
    pings: {},
    room: null,
    team: 0,
    match: null,
  });

  /** Handles a lobby message; false if it is not one. */
  const onMessage = (p: LobbyPlayer, msg: { t: string } & Record<string, unknown>): boolean => {
    switch (msg.t) {
      case 'queue':
        p.card = sanitizeCard(msg as CardMsg);
        p.pings = sanitizePings(msg.pings);
        if (p.match && !p.match.ended) break;
        p.match = null;
        if (p.room) break;
        if (msg.mode === '2v2') queue2v2([p]);
        else queue1v1(p);
        break;
      case 'roomCreate':
        if (p.match) break;
        p.card = sanitizeCard(msg as CardMsg);
        p.pings = sanitizePings(msg.pings);
        createRoom(p, msg.kind === 'friendly' ? 'friendly' : 'party');
        break;
      case 'roomJoin':
        if (p.match) break;
        p.card = sanitizeCard(msg as CardMsg);
        p.pings = sanitizePings(msg.pings);
        joinRoom(p, typeof msg.code === 'string' ? msg.code.replace(/\D/g, '').slice(0, 4) : '');
        break;
      case 'roomTeam':
        switchTeam(p);
        break;
      case 'roomStart':
        startRoom(p);
        break;
      case 'leave':
        // The relay decides forfeits of matches against people; filler matches are decided here.
        quitBot(p);
        p.match = null;
        leaveQueues(p);
        leaveRoom(p);
        break;
      case 'auth': {
        p.card = sanitizeCard(msg as CardMsg);
        const tr = ranking.auth(String(msg.id ?? ''), String(msg.token ?? ''), p.card);
        if (tr === null) p.send({ t: 'authFail' });
        else {
          p.id = String(msg.id);
          p.send({ t: 'authed', trophies: tr });
        }
        break;
      }
      case 'result':
        onResult(p, String(msg.matchId ?? ''), msg.winner);
        break;
      case 'board': {
        const period: BoardPeriod = msg.period === 'week' || msg.period === 'month' ? msg.period : 'all';
        const b = ranking.board(period, p.id);
        p.send({ t: 'board', period, rows: b.rows, me: b.me });
        break;
      }
      case 'prizes':
        if (p.id) p.send({ t: 'prizes', list: ranking.prizes(p.id) });
        break;
      case 'claim':
        if (p.id && Number.isInteger(msg.pid)) p.send({ t: 'claimed', pid: msg.pid as number, ok: ranking.claim(p.id, msg.pid as number) });
        break;
      case 'save': {
        if (!p.id || typeof msg.data !== 'string' || msg.data.length > MAX_SAVE || !Number.isInteger(msg.rev)) break;
        const r = ranking.saveData(p.id, msg.rev as number, msg.data);
        p.send({ t: 'saved', rev: r.rev, ok: r.ok });
        break;
      }
      case 'load': {
        if (!p.id) break;
        const d = ranking.loadData(p.id);
        p.send({ t: 'loaded', rev: d?.rev ?? 0, data: d?.data ?? null });
        break;
      }
      case 'deleteAccount':
        if (!p.id) break;
        ranking.deleteAccount(p.id);
        log(`account ${p.id.slice(0, 6)}… deleted`);
        p.id = null;
        p.send({ t: 'deleted', ok: true });
        break;
      case 'transferCode':
        if (p.id) p.send({ t: 'transferCode', code: ranking.transferCode(p.id) });
        break;
      case 'setName': {
        if (!p.id) break;
        const r = ranking.setName(p.id, typeof msg.name === 'string' ? msg.name.slice(0, 64) : '');
        if (r.ok) p.card = { ...p.card, name: r.name };
        p.send(r.ok ? { t: 'nameResult', ok: true, name: r.name } : { t: 'nameResult', ok: false, name: r.name, reason: r.reason, suggestions: r.suggestions });
        break;
      }
      case 'report': {
        // Signed-in players only, a handful per connection (no flooding the admin list).
        p.reports = (p.reports ?? 0) + 1;
        if (!p.id || p.reports > 10 || typeof msg.name !== 'string') break;
        ranking.report(p.id, msg.name, typeof msg.reason === 'string' ? msg.reason : 'other');
        break;
      }
      case 'redeem': {
        // A few tries per connection: codes cannot be guessed by brute force.
        p.redeemTries = (p.redeemTries ?? 0) + 1;
        // ...and few wrong codes per minute server-wide (reconnecting does not help).
        const now = clock();
        if (now - redeemWindow > 60_000) {
          redeemWindow = now;
          redeemFails = 0;
        }
        if (p.redeemTries > 5 || redeemFails >= 30) {
          p.send({ t: 'redeemFail', code: 'tries' });
          break;
        }
        const code = typeof msg.code === 'string' ? msg.code.replace(/\D/g, '') : '';
        const r = code.length === 12 ? ranking.redeem(code) : null;
        if (r) {
          p.send({ t: 'redeemed', id: r.id, token: r.token });
          log(`account ${r.id.slice(0, 6)}… moved to a new phone`);
        } else {
          redeemFails++;
          p.send({ t: 'redeemFail', code: 'bad' });
        }
        break;
      }
      default:
        return false;
    }
    return true;
  };

  /** The socket closed: forget queues and rooms (forfeits come from the relay). */
  const closed = (p: LobbyPlayer) => {
    leaveQueues(p);
    leaveRoom(p);
    p.match = null;
  };

  const close = () => clearInterval(timer);

  return { newPlayer, onMessage, closed, close, tick, relayEvents, stats };
}

/** Never trust client text: trim, strip control characters, cap length. */
export function sanitizeCard(m: CardMsg): PlayerCard {
  const raw = typeof m.name === 'string' ? m.name : '';
  const clean = [...raw.replace(/[\p{Cc}\p{Cf}]/gu, '').trim()].slice(0, 16).join('');
  // Opponents see this name: an offensive one never goes out (App Store rule 1.2).
  const name = clean && !offensiveName(clean) ? clean : 'Player';
  const trophies = Number.isFinite(m.trophies) ? Math.max(0, Math.min(1_000_000, Math.floor(m.trophies as number))) : 0;
  const look = Number.isInteger(m.look) ? Math.max(0, Math.min(255, m.look as number)) : 0;
  const lvl = Number.isInteger(m.lvl) ? Math.max(1, Math.min(10, m.lvl as number)) : 1;
  const form = typeof m.form === 'string' ? m.form.replace(/[^WL]/g, '').slice(-5) : '';
  const okPw = (v: unknown) => (Number.isInteger(v) && (v as number) >= 0 && (v as number) <= 6 ? (v as number) : 0);
  const pw: [number, number] = Array.isArray(m.pw) ? [okPw(m.pw[0]), okPw(m.pw[1])] : [0, 0];
  const four = (v: unknown, max: number): [number, number, number, number] => {
    const a = Array.isArray(v) ? v : [];
    const c = (x: unknown) => (Number.isInteger(x) ? Math.max(0, Math.min(max, x as number)) : 0);
    return [c(a[0]), c(a[1]), c(a[2]), c(a[3])];
  };
  const cc = typeof m.cc === 'string' && /^[a-z]{2}$/.test(m.cc) ? m.cc : 'xx';
  return { name, trophies, look, lvl, form, pw, acc: four(m.acc, 20), gear: four(m.gear, 12), kit: Number.isInteger(m.kit) ? Math.max(0, Math.min(6, m.kit as number)) : 0, cc };
}

/** Resident bot i: mostly from Turkey at first, spread over the trophy ladder. */
const RESIDENT_LEVELS = [160, 240, 320, 420, 520, 640, 780, 930, 1120, 1350, 1650, 2050];
function residentProfile(i: number): { name: string; cc: string; look: number; target: number } {
  const r = rng(0x1234567 + i * 7919 + Date.now());
  const cc = fakeCountry(i % 3 === 2 ? undefined : 'tr', r);
  return { name: nickname(cc, r), cc, look: Math.floor(r() * 8), target: RESIDENT_LEVELS[i % RESIDENT_LEVELS.length] + Math.floor(r() * 60) };
}
