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
    `);
    // Resident computer players: bot = the trophy level they hover around (0 = a person).
    const cols = this.db.prepare('PRAGMA table_info(players)').all() as { name: string }[];
    if (!cols.some((c) => c.name === 'bot')) this.db.exec('ALTER TABLE players ADD COLUMN bot INTEGER NOT NULL DEFAULT 0');
    if (!cols.some((c) => c.name === 'games')) this.db.exec('ALTER TABLE players ADD COLUMN games INTEGER NOT NULL DEFAULT 0');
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
        .prepare('INSERT INTO players (id, token, name, cc, look, trophies, updated, bot) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
        .run(randomBytes(8).toString('hex'), hash(randomBytes(32).toString('hex')), b.name, b.cc, b.look, start, now, b.target);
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
  auth(id: string, token: string, card: PlayerCard): number | null {
    if (!/^[a-f0-9]{16,32}$/.test(id) || !/^[a-f0-9]{32,64}$/.test(token)) return null;
    const row = this.db.prepare('SELECT token, trophies FROM players WHERE id = ?').get(id) as { token: string; trophies: number } | undefined;
    const now = this.clock();
    if (!row) {
      this.db.prepare('INSERT INTO players (id, token, name, cc, look, updated) VALUES (?, ?, ?, ?, ?, ?)').run(id, hash(token), card.name, card.cc ?? 'xx', card.look, now);
      return 0;
    }
    if (row.token !== hash(token)) return null;
    this.db.prepare('UPDATE players SET name = ?, cc = ?, look = ?, updated = ? WHERE id = ?').run(card.name, card.cc ?? 'xx', card.look, now, id);
    return row.trophies;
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

