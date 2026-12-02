import { sys } from 'cc';
import { ACHIEVEMENT_IDS, LEADERBOARD_IDS } from './gamesIds';
import { call, isAndroid, isMobileNative, on } from './native';

/** What the game has earned, by its own rules (computed from the saved profile). */
export interface GamesState {
  /** Achievement keys reached, e.g. "wins:2" (see gamesIds.ts). */
  earned: string[];
  scores: Partial<Record<keyof typeof LEADERBOARD_IDS, number>>;
}

/**
 * Google Play Games: achievements (they give Play Games XP, i.e. the player's
 * level), leaderboards and the native lists. It sends STATE, not events: after
 * every sign-in all earned achievements and best scores go out, so progress
 * made before signing in (or restored from the cloud) is never lost. Within a
 * run only what changed is sent again.
 */
export class PlayGamesBridge {
  readonly available = isAndroid();
  private signedIn = false;
  private readonly sent = new Set<string>();
  private readonly sentScores = new Map<string, number>();

  constructor(private readonly state: () => GamesState) {
    if (!this.available) return;
    on('games.auth', (ok) => {
      this.signedIn = ok === '1';
      this.sent.clear();
      this.sentScores.clear();
      this.sync();
    });
    call('initGames');
  }

  /** Pushes new achievements and better scores (call after anything that may earn them). */
  sync(): void {
    if (!this.signedIn) return;
    const s = this.state();
    for (const key of s.earned) {
      const id = ACHIEVEMENT_IDS[key];
      if (!id || this.sent.has(key)) continue;
      this.sent.add(key);
      call('unlockAchievement', id);
    }
    for (const [key, score] of Object.entries(s.scores) as [keyof typeof LEADERBOARD_IDS, number][]) {
      const id = LEADERBOARD_IDS[key];
      if (!id || score <= 0 || (this.sentScores.get(key) ?? -1) >= score) continue;
      this.sentScores.set(key, score);
      call('submitScore', JSON.stringify({ id, score }));
    }
  }

  showAchievements(): void {
    if (!this.signedIn) call('gamesSignIn');
    else call('showAchievements');
  }

  showLeaderboards(): void {
    if (!this.signedIn) call('gamesSignIn');
    else call('showLeaderboards');
  }
}

// ------------------------------------------------------------------ review

const REVIEW_KEY = 'kt.review';
/** Ask only players who have enjoyed a few wins, at most every 3 weeks, 3 times ever. */
const REVIEW_MIN_WINS = 5;
const REVIEW_GAP_MS = 21 * 24 * 3600 * 1000;
const REVIEW_MAX_ASKS = 3;

/**
 * The store's in-app review sheet after a win (never a reward for it: Play and
 * Apple both forbid that). The store itself may still decide not to show the sheet.
 */
export function maybeAskReview(wins: number, wonNow: boolean): void {
  if (!isMobileNative() || !wonNow || wins < REVIEW_MIN_WINS) return;
  let seen = { n: 0, at: 0 };
  try {
    seen = { ...seen, ...(JSON.parse(sys.localStorage.getItem(REVIEW_KEY) ?? '{}') as typeof seen) };
  } catch {
    // a broken record counts as never asked
  }
  const now = Date.now();
  if (seen.n >= REVIEW_MAX_ASKS || now - seen.at < REVIEW_GAP_MS) return;
  sys.localStorage.setItem(REVIEW_KEY, JSON.stringify({ n: seen.n + 1, at: now }));
  call('requestReview');
}

// ------------------------------------------------------------------ invites

/** Invite page: opens the game on the room (or the store if it is not installed). */
export const INVITE_URL = 'https://ekremtekerek.github.io/kafatenisi-oda.html';

export function inviteLink(code: string): string {
  return `${INVITE_URL}#${code}`;
}

/** The system share sheet on phones; the browser's on the web (when it has one). */
export function shareText(text: string): void {
  if (isMobileNative()) {
    call('share', text);
    return;
  }
  const nav = (globalThis as { navigator?: { share?: (d: { text: string }) => Promise<void> } }).navigator;
  void nav?.share?.({ text }).catch(() => undefined);
}

/** Room codes from invite links (kafatenisi://room/1234), including the one that started the app. */
export function onRoomLink(listener: (code: string) => void): void {
  if (!isMobileNative()) {
    // Web build: ?room=1234 joins too (handy for testing the flow).
    const m = /[?&]room=(\d{4})/.exec((globalThis as { location?: { search?: string } }).location?.search ?? '');
    if (m) setTimeout(() => listener(m[1]), 0);
    return;
  }
  on('link.room', listener);
  call('flushLink');
}
