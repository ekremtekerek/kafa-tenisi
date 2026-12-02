import { createHash, randomBytes } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import type { BoardPeriod, BoardRow, MonthlyPrize, PlayerCard } from '../../client/assets/scripts/net/protocol';

/**
 * Persistent rankings (SQLite, built into Node).
 *
 * Points only come from ONLINE matches the server itself saw end (both sides
 * reported the same winner, or someone left): a client can never post a score.
 * Each player keeps an all-time trophy count plus points per week and month.
 * When a month is over its top 10 get prizes, collected from the game's inbox.
 */

/** Trophy change per result (same as the client's online reward). */
export const WIN_POINTS = 30;
export const LOSS_POINTS = -15;
export const BOARD_SIZE = 100;

/** Prize for monthly rank r (1-based): the champion gets the most. */
export function monthlyPrize(rank: number): { gems: number; pack: number } | null {
  if (rank === 1) return { gems: 300, pack: 3 };
  if (rank <= 3) return { gems: 150, pack: 2 };
  if (rank <= 10) return { gems: 50, pack: 1 };
  return null;
}

/** UTC week number since the epoch, weeks start on Monday. */
export function weekKey(now: number): string {
  return `w${Math.floor((Math.floor(now / 86_400_000) + 3) / 7)}`;
}

export function monthKey(now: number): string {
  const d = new Date(now);
  return `m${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

function prevMonthKey(now: number): string {
  const d = new Date(now);
  return monthKey(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1) - 1);
}

const hash = (s: string) => createHash('sha256').update(s).digest('hex');

/** Nicknames: 3-16 letters/digits plus _ and ., at least one letter. */
export const NAME_MIN = 3;
export const NAME_MAX = 16;
const NAME_RE = /^[\p{L}\p{M}\p{N}_.]+$/u;
const RESERVED = ['admin', 'moderator', 'kafatenisi', 'headtennis', 'support', 'destek'];
/**
 * Offensive words refused anywhere in a nickname (App Store rule 1.2: filter
 * objectionable user content). Compared on nameKey() with separators removed,
 * so "f.u_c.k" is caught too. Roots, not every inflection; reports and the
 * admin rename cover what slips through.
 */
const BLOCKED = [
  // en
  'fuck', 'shit', 'bitch', 'cunt', 'dick', 'pussy', 'whore', 'slut', 'nigg', 'fagg', 'nazi', 'hitler', 'porn', 'penis', 'vagina', 'asshole', 'bastard', 'retard', 'rapist',
  // tr
  // (no short roots like "sik", "got", "amin": they hit real names such as Musik, Gotham, Amin)
  'amk', 'aminak', 'amcik', 'orospu', 'oruspu', 'piç', 'sikiş', 'sikis', 'siktir', 'sikerim', 'yarrak', 'yarak', 'ibne', 'kahpe', 'pezevenk', 'gavat', 'kaltak', 'sürtük', 'götveren',
  // es / pt / it / fr / de
  'puta', 'puto', 'mierda', 'pendejo', 'cabron', 'coño', 'caralho', 'porra', 'buceta', 'viado', 'cazzo', 'stronzo', 'troia', 'merde', 'salope', 'connard', 'enculé', 'scheiß', 'scheiss', 'fotze', 'hure', 'wichser',
  // ru / uk (Cyrillic roots)
  'хуй', 'хуе', 'пизд', 'еба', 'ёба', 'бля', 'сука', 'мудак', 'пидор', 'гандон',
];
const blockedKey = (name: string) => nameKey(name).replace(/[_.s]/g, '');
/** True when the name contains a blocked word. */
export function offensiveName(name: string): boolean {
  const k = blockedKey(name);
  return BLOCKED.some((w) => k.includes(blockedKey(w)));
}

/** Comparison key: "Ali", "ALİ", "alı" and "ali" are the same name. */
export function nameKey(name: string): string {
  return name.normalize('NFKC').replace(/[İIı]/g, 'i').toLowerCase();
}

export function validName(name: string): boolean {
  const n = [...name].length;
  return n >= NAME_MIN && n <= NAME_MAX && NAME_RE.test(name) && /\p{L}/u.test(name) && !RESERVED.some((r) => nameKey(name).includes(r)) && !offensiveName(name);
}

export type NameResult = { ok: true; name: string } | { ok: false; name: string; reason: 'taken' | 'invalid'; suggestions: string[] };

export class Ranking {
  private readonly db: DatabaseSync;
  private readonly clock: () => number;

  constructor(file = ':memory:', clock: () => number = Date.now) {
    this.clock = clock;
    this.db = new DatabaseSync(file);
    this.db.exec(`
      PRAGMA journal_mode = WAL;
      PRAGMA synchronous = NORMAL;
      CREATE TABLE IF NOT EXISTS players (
        id TEXT PRIMARY KEY, token TEXT NOT NULL, name TEXT NOT NULL, cc TEXT NOT NULL,
        look INTEGER NOT NULL, trophies INTEGER NOT NULL DEFAULT 0, wins INTEGER NOT NULL DEFAULT 0,
        updated INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS scores (
        period TEXT NOT NULL, id TEXT NOT NULL, points INTEGER NOT NULL DEFAULT 0, wins INTEGER NOT NULL DEFAULT 0,
        PRIMARY KEY (period, id));
      CREATE INDEX IF NOT EXISTS scores_rank ON scores (period, points DESC);
      CREATE INDEX IF NOT EXISTS players_rank ON players (trophies DESC);
      CREATE TABLE IF NOT EXISTS prizes (
        pid INTEGER PRIMARY KEY AUTOINCREMENT, id TEXT NOT NULL, period TEXT NOT NULL, rank INTEGER NOT NULL,
        gems INTEGER NOT NULL, pack INTEGER NOT NULL, claimed INTEGER NOT NULL DEFAULT 0);
      CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS saves (id TEXT PRIMARY KEY, rev INTEGER NOT NULL, data TEXT NOT NULL, updated INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS transfers (code TEXT PRIMARY KEY, id TEXT NOT NULL UNIQUE, made INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS reports (rid INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER NOT NULL, reporter TEXT NOT NULL, name TEXT NOT NULL, reason TEXT NOT NULL, done INTEGER NOT NULL DEFAULT 0);
    `);
    // Resident computer players: bot = the trophy level they hover around (0 = a person).
    const cols = this.db.prepare('PRAGMA table_info(players)').all() as { name: string }[];
    if (!cols.some((c) => c.name === 'bot')) this.db.exec('ALTER TABLE players ADD COLUMN bot INTEGER NOT NULL DEFAULT 0');
    if (!cols.some((c) => c.name === 'games')) this.db.exec('ALTER TABLE players ADD COLUMN games INTEGER NOT NULL DEFAULT 0');
    // Nickname key for "is this name taken" (not unique: older default names may repeat).
    if (!cols.some((c) => c.name === 'nkey')) this.db.exec("ALTER TABLE players ADD COLUMN nkey TEXT NOT NULL DEFAULT ''");
    this.db.exec('CREATE INDEX IF NOT EXISTS players_nkey ON players (nkey)');
    // First sign-in time (0 = before this column) and whether the nickname was chosen.
    if (!cols.some((c) => c.name === 'created')) this.db.exec('ALTER TABLE players ADD COLUMN created INTEGER NOT NULL DEFAULT 0');
    if (!cols.some((c) => c.name === 'named')) this.db.exec('ALTER TABLE players ADD COLUMN named INTEGER NOT NULL DEFAULT 0');
    const fill = this.db.prepare('UPDATE players SET nkey = ? WHERE id = ?');
    for (const r of this.db.prepare("SELECT id, name FROM players WHERE nkey = ''").all() as { id: string; name: string }[]) fill.run(nameKey(r.name), r.id);
  }

  // ------------------------------------------------------------ nicknames

  /** Whether another player (or a resident bot) already uses this name. */
  nameTaken(name: string, exceptId = ''): boolean {
    return !!this.db.prepare('SELECT 1 FROM players WHERE nkey = ? AND id != ? LIMIT 1').get(nameKey(name), exceptId);
  }

  /** A few free names close to `wanted` (for "this name is taken"). */
  suggestNames(wanted: string, count = 3): string[] {
    let base = [...wanted.replace(/[^\p{L}\p{M}\p{N}_.]/gu, '').replace(/\d+$/, '')].slice(0, NAME_MAX - 4).join('');
    if (!validName(base + '00')) base = 'Tenis';
    const rnd = (lo: number, hi: number) => lo + Math.floor(Math.random() * (hi - lo + 1));
    const out: string[] = [];
    for (let i = 0; i < 40 && out.length < count; i++) {
      const c = i % 3 === 0 ? `${base}${rnd(10, 99)}` : i % 3 === 1 ? `${base}_${rnd(1, 999)}` : `${base}${['Pro', 'Star', 'King', 'Ace', 'X'][rnd(0, 4)]}`;
      if (validName(c) && !out.some((o) => nameKey(o) === nameKey(c)) && !this.nameTaken(c)) out.push(c);
    }
    return out;
  }

  /** Sets a player's chosen nickname if it is valid and nobody else has it. */
  setName(id: string, raw: string): NameResult {
    const name = raw.normalize('NFKC').trim();
    if (!validName(name)) return { ok: false, name, reason: 'invalid', suggestions: this.suggestNames(name) };
    if (this.nameTaken(name, id)) return { ok: false, name, reason: 'taken', suggestions: this.suggestNames(name) };
    const r = this.db.prepare('UPDATE players SET name = ?, nkey = ?, named = 1, updated = ? WHERE id = ?').run(name, nameKey(name), this.clock(), id);
    if (Number(r.changes) !== 1) return { ok: false, name, reason: 'invalid', suggestions: [] };
    return { ok: true, name };
  }

  // ------------------------------------------------------------ reports (App Store rule 1.2)

  /** A player reported a nickname. At most one open report per reporter and name. */
  report(reporter: string, name: string, reason: string): boolean {
    const n = name.normalize('NFKC').trim().slice(0, 40);
    if (!n) return false;
    const r = reason === 'name' || reason === 'cheat' || reason === 'other' ? reason : 'other';
    const dup = this.db.prepare('SELECT 1 FROM reports WHERE reporter = ? AND name = ? AND done = 0').get(reporter, n);
    if (dup) return true;
    this.db.prepare('INSERT INTO reports (at, reporter, name, reason) VALUES (?, ?, ?, ?)').run(this.clock(), reporter, n, r);
    return true;
  }

  /** Open reports, grouped by name, most reported first (admin page). */
  openReports(): { name: string; count: number; reasons: string; last: number }[] {
    return this.db
      .prepare("SELECT name, COUNT(*) AS count, GROUP_CONCAT(DISTINCT reason) AS reasons, MAX(at) AS last FROM reports WHERE done = 0 GROUP BY name ORDER BY count DESC, last DESC LIMIT 200")
      .all() as { name: string; count: number; reasons: string; last: number }[];
  }

  /**
   * Admin action on a reported name: players holding it get a neutral generated
   * name (they can pick a new one), and its reports are closed. Returns how many
   * players were renamed.
   */
  resetName(name: string): number {
    const key = nameKey(name.normalize('NFKC').trim());
    const ids = this.db.prepare('SELECT id FROM players WHERE nkey = ? AND bot = 0').all(key) as { id: string }[];
    for (const { id } of ids) {
      let fresh = '';
      for (let i = 0; i < 50 && !fresh; i++) {
        const c = 'Player' + (1000 + Math.floor(Math.random() * 9000));
        if (!this.nameTaken(c)) fresh = c;
      }
      this.db.prepare('UPDATE players SET name = ?, nkey = ?, named = 0, updated = ? WHERE id = ?').run(fresh, nameKey(fresh), this.clock(), id);
    }
    this.db.prepare('UPDATE reports SET done = 1 WHERE name = ? COLLATE NOCASE').run(name);
    return ids.length;
  }

  /** Closes a name's reports without changing anything (the name is fine). */
  dismissReports(name: string): void {
    this.db.prepare('UPDATE reports SET done = 1 WHERE name = ? COLLATE NOCASE').run(name);
  }

  // ------------------------------------------------------------ resident bots

  /**
   * Keeps `count` resident computer players on the boards. They play now and
   * then (simulateBots), and matchmaking may send them as filler opponents, so
   * the names met in matches are the names on the boards.
   */
  ensureBots(count: number, make: (i: number) => { name: string; cc: string; look: number; target: number }): number {
    const have = (this.db.prepare('SELECT COUNT(*) AS n FROM players WHERE bot > 0').get() as { n: number }).n;
    const now = this.clock();
    for (let i = have; i < count; i++) {
      const b = make(i);
      const start = Math.round(b.target * (0.55 + Math.random() * 0.4));
      this.db
        .prepare('INSERT INTO players (id, token, name, cc, look, trophies, updated, bot, nkey) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
        .run(randomBytes(8).toString('hex'), hash(randomBytes(32).toString('hex')), b.name, b.cc, b.look, start, now, b.target, nameKey(b.name));
    }
    return Math.max(0, count - have);
  }

  /**
   * One round of resident-bot activity: each plays a match with a small chance,
   * winning more often below its level and less above it.
   */
  simulateBots(activity = 0.08): number {
    const bots = this.db.prepare('SELECT id, trophies, bot FROM players WHERE bot > 0').all() as { id: string; trophies: number; bot: number }[];
    let games = 0;
    for (const b of bots) {
      // A steady per-bot rhythm: some play a lot, some rarely.
      const rate = activity * (0.4 + (parseInt(b.id.slice(0, 2), 16) / 255) * 1.2);
      if (Math.random() >= rate) continue;
      // +30 a win, -15 a loss: 1/3 is break-even, so they hover around their level.
      const win = Math.random() < (b.trophies < b.bot ? 0.55 : 0.25);
      this.record(win ? [b.id] : [], win ? [] : [b.id]);
      games++;
    }
    return games;
  }

  /** A resident bot with trophies near `trophies` (null if none). */
  botNear(trophies: number): { id: string; name: string; cc: string; look: number; trophies: number } | null {
    const near = this.db.prepare('SELECT id, name, cc, look, trophies FROM players WHERE bot > 0 ORDER BY ABS(trophies - ?) LIMIT 4').all(trophies) as { id: string; name: string; cc: string; look: number; trophies: number }[];
    const ok = near.filter((b) => Math.abs(b.trophies - trophies) <= 250);
    return ok.length ? ok[Math.floor(Math.random() * ok.length)] : null;
  }

  close(): void {
    this.db.close();
  }

  /**
   * Signs a player in. A new id is registered with its token; a known id must
   * show the same token (ids are public on the boards, tokens never leave the
   * phone). Returns the player's server trophies, or null if refused.
   */
  auth(id: string, token: string, cardIn: PlayerCard): number | null {
    if (!/^[a-f0-9]{16,32}$/.test(id) || !/^[a-f0-9]{32,64}$/.test(token)) return null;
    // The boards show this name: an offensive one is replaced (names are otherwise claimed with setName).
    const card = offensiveName(cardIn.name) ? { ...cardIn, name: 'Player' } : cardIn;
    const row = this.db.prepare('SELECT token, trophies, name FROM players WHERE id = ?').get(id) as { token: string; trophies: number; name: string } | undefined;
    const now = this.clock();
    if (!row) {
      this.db.prepare('INSERT INTO players (id, token, name, cc, look, updated, nkey, created) VALUES (?, ?, ?, ?, ?, ?, ?, ?)').run(id, hash(token), card.name, card.cc ?? 'xx', card.look, now, nameKey(card.name), now);
      return 0;
    }
    if (row.token !== hash(token)) return null;
    // A name someone else holds is not taken over this way (nicknames are claimed with setName).
    const name = row.name === card.name || !this.nameTaken(card.name, id) ? card.name : row.name;
    this.db.prepare('UPDATE players SET name = ?, nkey = ?, cc = ?, look = ?, updated = ? WHERE id = ?').run(name, nameKey(name), card.cc ?? 'xx', card.look, now, id);
    return row.trophies;
  }

  /** The owner's list (admin page): people only, no bots, no ids or tokens. */
  adminPlayers(): { summary: { total: number; day: number; week: number; named: number; saves: number }; players: { name: string; cc: string; trophies: number; wins: number; games: number; seen: number; created: number; named: boolean }[] } {
    const now = this.clock();
    const n = (sql: string, ...a: number[]) => (this.db.prepare(sql).get(...a) as { n: number }).n;
    const players = (this.db.prepare('SELECT name, cc, trophies, wins, games, updated AS seen, created, named FROM players WHERE bot = 0 ORDER BY updated DESC LIMIT 5000').all() as { name: string; cc: string; trophies: number; wins: number; games: number; seen: number; created: number; named: number }[]).map((p) => ({ ...p, named: p.named === 1 }));
    return {
      summary: {
        total: n('SELECT COUNT(*) AS n FROM players WHERE bot = 0'),
        day: n('SELECT COUNT(*) AS n FROM players WHERE bot = 0 AND updated > ?', now - 86_400_000),
        week: n('SELECT COUNT(*) AS n FROM players WHERE bot = 0 AND updated > ?', now - 7 * 86_400_000),
        named: n('SELECT COUNT(*) AS n FROM players WHERE bot = 0 AND named = 1'),
        saves: n('SELECT COUNT(*) AS n FROM saves s JOIN players p ON p.id = s.id WHERE p.bot = 0'),
      },
      players,
    };
  }

  /** Rated matches and wins of a player (zeros for unknown ids). */
  results(id: string): { games: number; wins: number } {
    return (this.db.prepare('SELECT games, wins FROM players WHERE id = ?').get(id) as { games: number; wins: number } | undefined) ?? { games: 0, wins: 0 };
  }

  /** Rated matches a player has played (0 for unknown ids). */
  games(id: string): number {
    return (this.db.prepare('SELECT games FROM players WHERE id = ?').get(id) as { games: number } | undefined)?.games ?? 0;
  }

  /** A rated result: winners and losers by player id. Returns new trophies per id. */
  record(winners: string[], losers: string[]): Map<string, number> {
    const now = this.clock();
    const periods = [weekKey(now), monthKey(now)];
    const out = new Map<string, number>();
    const apply = (id: string, won: boolean) => {
      const d = won ? WIN_POINTS : LOSS_POINTS;
      this.db.prepare('UPDATE players SET trophies = MAX(0, trophies + ?), wins = wins + ?, games = games + 1, updated = ? WHERE id = ?').run(d, won ? 1 : 0, now, id);
      for (const period of periods) {
        this.db
          .prepare('INSERT INTO scores (period, id, points, wins) VALUES (?, ?, MAX(0, ?), ?) ON CONFLICT(period, id) DO UPDATE SET points = MAX(0, points + ?), wins = wins + ?')
          .run(period, id, d, won ? 1 : 0, d, won ? 1 : 0);
      }
      const r = this.db.prepare('SELECT trophies FROM players WHERE id = ?').get(id) as { trophies: number } | undefined;
      if (r) out.set(id, r.trophies);
    };
    // One transaction per result: a single disk sync, and all-or-nothing.
    this.db.exec('BEGIN');
    try {
      for (const id of winners) apply(id, true);
      for (const id of losers) apply(id, false);
      this.db.exec('COMMIT');
    } catch (e) {
      this.db.exec('ROLLBACK');
      throw e;
    }
    return out;
  }

  /** Top players of a period plus the asker's own rank (0 = unranked). */
  board(period: BoardPeriod, me: string | null): { rows: BoardRow[]; me: { rank: number; points: number } } {
    this.settleMonths();
    const now = this.clock();
    const key = period === 'week' ? weekKey(now) : period === 'month' ? monthKey(now) : null;
    type Row = { id: string; name: string; cc: string; look: number; points: number; trophies: number };
    const rows = (
      key
        ? this.db
            .prepare('SELECT p.id, p.name, p.cc, p.look, s.points, p.trophies FROM scores s JOIN players p ON p.id = s.id WHERE s.period = ? AND s.points > 0 ORDER BY s.points DESC, p.updated ASC LIMIT ?')
            .all(key, BOARD_SIZE)
        : this.db.prepare('SELECT id, name, cc, look, trophies AS points, trophies FROM players WHERE trophies > 0 ORDER BY trophies DESC, updated ASC LIMIT ?').all(BOARD_SIZE)
    ) as Row[];
    let mine = { rank: 0, points: 0 };
    if (me) {
      const pts = key
        ? ((this.db.prepare('SELECT points FROM scores WHERE period = ? AND id = ?').get(key, me) as { points: number } | undefined)?.points ?? 0)
        : ((this.db.prepare('SELECT trophies FROM players WHERE id = ?').get(me) as { trophies: number } | undefined)?.trophies ?? 0);
      if (pts > 0) {
        const above = key
          ? (this.db.prepare('SELECT COUNT(*) AS n FROM scores WHERE period = ? AND points > ?').get(key, pts) as { n: number }).n
          : (this.db.prepare('SELECT COUNT(*) AS n FROM players WHERE trophies > ?').get(pts) as { n: number }).n;
        mine = { rank: above + 1, points: pts };
      }
    }
    return {
      rows: rows.map((r, i) => ({ rank: i + 1, name: r.name, cc: r.cc, look: r.look, points: r.points, trophies: r.trophies, me: r.id === me })),
      me: mine,
    };
  }

  /** Awards last month's top 10 once (lazy: on the first board request of a new month). */
  settleMonths(): void {
    const prev = prevMonthKey(this.clock());
    const done = this.db.prepare('SELECT v FROM meta WHERE k = ?').get(`settled:${prev}`);
    if (done) return;
    const top = this.db.prepare('SELECT s.id, p.bot FROM scores s JOIN players p ON p.id = s.id WHERE s.period = ? AND s.points > 0 ORDER BY s.points DESC LIMIT 10').all(prev) as { id: string; bot: number }[];
    // Ranks as the board showed them; resident bots take no prizes.
    top.forEach((r, i) => {
      const p = monthlyPrize(i + 1);
      if (p && !r.bot) this.db.prepare('INSERT INTO prizes (id, period, rank, gems, pack) VALUES (?, ?, ?, ?, ?)').run(r.id, prev, i + 1, p.gems, p.pack);
    });
    this.db.prepare('INSERT INTO meta (k, v) VALUES (?, ?)').run(`settled:${prev}`, String(this.clock()));
  }

  /** Unclaimed monthly prizes of a player. */
  prizes(id: string): MonthlyPrize[] {
    this.settleMonths();
    return (this.db.prepare('SELECT pid, period, rank, gems, pack FROM prizes WHERE id = ? AND claimed = 0').all(id) as { pid: number; period: string; rank: number; gems: number; pack: number }[]).map((r) => ({
      pid: r.pid,
      period: r.period,
      rank: r.rank,
      gems: r.gems,
      pack: r.pack,
    }));
  }

  /** Marks a prize collected; false if it was not this player's or already taken. */
  // ------------------------------------------------------------ cloud save

  /** Stores a player's profile if `rev` is newer. Returns the stored rev and whether this one was taken. */
  saveData(id: string, rev: number, data: string): { ok: boolean; rev: number } {
    const row = this.db.prepare('SELECT rev FROM saves WHERE id = ?').get(id) as { rev: number } | undefined;
    if (row && row.rev >= rev) return { ok: false, rev: row.rev };
    this.db.prepare('INSERT INTO saves (id, rev, data, updated) VALUES (?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET rev = excluded.rev, data = excluded.data, updated = excluded.updated').run(id, rev, data, this.clock());
    return { ok: true, rev };
  }

  loadData(id: string): { rev: number; data: string } | null {
    return (this.db.prepare('SELECT rev, data FROM saves WHERE id = ?').get(id) as { rev: number; data: string } | undefined) ?? null;
  }

  /** The account's transfer code (12 digits), made once and kept until it is used. */
  transferCode(id: string): string {
    const row = this.db.prepare('SELECT code FROM transfers WHERE id = ?').get(id) as { code: string } | undefined;
    if (row) return row.code;
    for (;;) {
      const code = Array.from(randomBytes(12), (b) => String(b % 10)).join('');
      if (code[0] === '0') continue;
      try {
        this.db.prepare('INSERT INTO transfers (code, id, made) VALUES (?, ?, ?)').run(code, id, this.clock());
        return code;
      } catch {
        // taken: try another
      }
    }
  }

  /**
   * Moves an account to a new phone: a new token replaces the old one (the old
   * phone is signed out) and the code is used up. Null if the code is unknown.
   */
  redeem(code: string): { id: string; token: string } | null {
    const row = this.db.prepare('SELECT id FROM transfers WHERE code = ?').get(code) as { id: string } | undefined;
    if (!row) return null;
    const token = randomBytes(24).toString('hex');
    this.db.prepare('UPDATE players SET token = ? WHERE id = ?').run(hash(token), row.id);
    this.db.prepare('DELETE FROM transfers WHERE code = ?').run(code);
    return { id: row.id, token };
  }

  /** Removes a player and everything kept about them (account deletion). */
  deleteAccount(id: string): void {
    this.db.exec('BEGIN');
    try {
      for (const table of ['scores', 'prizes', 'saves', 'transfers', 'players']) this.db.prepare(`DELETE FROM ${table} WHERE id = ?`).run(id);
      this.db.exec('COMMIT');
    } catch (e) {
      this.db.exec('ROLLBACK');
      throw e;
    }
  }

  claim(id: string, pid: number): boolean {
    const r = this.db.prepare('UPDATE prizes SET claimed = 1 WHERE pid = ? AND id = ? AND claimed = 0').run(pid, id);
    return Number(r.changes) === 1;
  }
}

