/**
 * Daily loop rules (engine-free, tested): win streak, daily quests, the
 * 14-day login calendar, watch & earn, the coach's coin pile.
 * State lives in the profile; these functions only read/modify plain data.
 */
import { rngFrom } from './economy';

/** A reward: coins, gems or a pack (opened by the caller). */
export interface Prize {
  coins?: number;
  gems?: number;
  pack?: number;
}

export interface Quest {
  id: QuestId;
  goal: number;
  prog: number;
  /** Reward taken. */
  claimed: boolean;
}

export type QuestId = 'play' | 'win' | 'points' | 'pack' | 'video' | 'upgrade' | 'online';

export interface DailyState {
  /** Local calendar day "YYYY-MM-DD" this state belongs to. */
  day: string;
  streakWins: number;
  quests: Quest[];
  bonusClaimed: boolean;
  videos: number;
  chestOpened: boolean;
  freePacks: number;
  /** Mini games today (absent in older saves = 0 / false). */
  wheelFree?: boolean;
  wheelAds?: number;
  scratches?: number;
}

export interface LoginState {
  /** Last day a calendar reward was claimed ("" = never). */
  lastDay: string;
  /** Next calendar slot to claim, 0..13. */
  next: number;
}

// ------------------------------------------------------------------ time

/** Local calendar day key. */
export function dayKey(ms: number): string {
  const d = new Date(ms);
  const p = (n: number) => (n < 10 ? '0' : '') + n;
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** Milliseconds until local midnight (for "renews in" labels). */
export function msToMidnight(ms: number): number {
  const d = new Date(ms);
  const next = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime();
  return next - ms;
}

function hashDay(day: string): number {
  let h = 2166136261;
  for (let i = 0; i < day.length; i++) h = Math.imul(h ^ day.charCodeAt(i), 16777619);
  return h >>> 0;
}

// ------------------------------------------------------------------ streak

export const STREAK_LEN = 5;
/** Prize for the n-th win of the day (1-based); the 5th pays double. */
export const STREAK_PRIZES: readonly Prize[] = [{ coins: 50 }, { coins: 80 }, { coins: 120 }, { gems: 5 }, { pack: 0 }];

// ------------------------------------------------------------------ quests

const QUEST_POOL: readonly { id: QuestId; goal: number; prize: Prize }[] = [
  { id: 'play', goal: 3, prize: { coins: 150 } },
  { id: 'win', goal: 2, prize: { gems: 10 } },
  { id: 'points', goal: 10, prize: { coins: 150 } },
  { id: 'pack', goal: 1, prize: { gems: 5 } },
  { id: 'video', goal: 1, prize: { gems: 5 } },
  { id: 'upgrade', goal: 1, prize: { coins: 200 } },
  { id: 'online', goal: 1, prize: { gems: 10 } },
];
export const QUESTS_PER_DAY = 4;
/** All quests of the day done -> this pack. */
export const QUEST_BONUS: Prize = { pack: 1 };

export function questPrize(id: QuestId): Prize {
  return QUEST_POOL.find((q) => q.id === id)?.prize ?? {};
}

/** The day's quests: the same for a given day (seeded), always including "play". */
export function questsFor(day: string): Quest[] {
  const rng = rngFrom(hashDay(day));
  const rest = QUEST_POOL.filter((q) => q.id !== 'play').slice();
  for (let i = rest.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [rest[i], rest[j]] = [rest[j], rest[i]];
  }
  return [QUEST_POOL[0], ...rest.slice(0, QUESTS_PER_DAY - 1)].map((q) => ({ id: q.id, goal: q.goal, prog: 0, claimed: false }));
}

// ------------------------------------------------------------------ watch & earn

export const VIDEO_CHEST_GOAL = 8;
export const VIDEO_PRIZE: Prize = { coins: 40 };
export const VIDEO_CHEST_PRIZE: Prize = { pack: 1 };
export const FREE_PACKS_PER_DAY = 2;

// ------------------------------------------------------------------ calendar

export const CALENDAR: readonly Prize[] = [
  { coins: 100 },
  { gems: 5 },
  { coins: 200 },
  { pack: 0 },
  { gems: 10 },
  { coins: 300 },
  { pack: 1 },
  { coins: 150 },
  { gems: 10 },
  { coins: 400 },
  { pack: 0 },
  { gems: 15 },
  { coins: 500 },
  { pack: 2 },
];

export function canClaimCalendar(l: LoginState, today: string): boolean {
  return l.lastDay !== today;
}

/** Claims today's calendar slot; returns the prize or null if already claimed today. */
export function claimCalendar(l: LoginState, today: string): Prize | null {
  if (!canClaimCalendar(l, today)) return null;
  const prize = CALENDAR[l.next];
  l.lastDay = today;
  l.next = (l.next + 1) % CALENDAR.length;
  return prize;
}

// ------------------------------------------------------------------ coach

export const COACH_PER_HOUR = 250;
export const COACH_CAP_HOURS = 4;

/** Coins waiting at the coach since `since` (ms). */
export function coachCoins(since: number, now: number): number {
  const hours = Math.max(0, now - since) / 3_600_000;
  return Math.floor(Math.min(hours, COACH_CAP_HOURS) * COACH_PER_HOUR);
}

// ------------------------------------------------------------------ day roll

/** Fresh state for a day (quests seeded by the day). */
export function freshDaily(day: string): DailyState {
  return { day, streakWins: 0, quests: questsFor(day), bonusClaimed: false, videos: 0, chestOpened: false, freePacks: 0 };
}

/** Returns today's state, resetting it when the day changed. */
export function rollDaily(d: DailyState | undefined, today: string): DailyState {
  return d && d.day === today ? d : freshDaily(today);
}

/** Adds progress to every unclaimed quest with this id. */
export function progressQuest(d: DailyState, id: QuestId, n = 1): void {
  for (const q of d.quests) if (q.id === id && !q.claimed) q.prog = Math.min(q.goal, q.prog + n);
}

/** Claims a finished quest; returns its prize or null. */
export function claimQuest(d: DailyState, i: number): Prize | null {
  const q = d.quests[i];
  if (!q || q.claimed || q.prog < q.goal) return null;
  q.claimed = true;
  return questPrize(q.id);
}

export function canClaimBonus(d: DailyState): boolean {
  return !d.bonusClaimed && d.quests.every((q) => q.claimed);
}

/** Records a win for the streak; returns the streak prize (or null when full). */
export function streakWin(d: DailyState): Prize | null {
  if (d.streakWins >= STREAK_LEN) return null;
  d.streakWins++;
  return STREAK_PRIZES[d.streakWins - 1];
}
