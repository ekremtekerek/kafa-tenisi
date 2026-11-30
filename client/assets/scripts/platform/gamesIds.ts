/**
 * Play Games Services ids, written by tools/play-games-config.mjs (which
 * creates the achievements and leaderboards in Play Console). An empty map
 * simply turns Play Games off for that part.
 *
 * Achievement keys are "<stat>:<step>" (meta/progress.ts ACHIEVEMENTS, step 0-based).
 */
export const ACHIEVEMENT_IDS: Readonly<Record<string, string>> = {};

export const LEADERBOARD_IDS: Readonly<Partial<Record<'trophies' | 'wins', string>>> = {};
