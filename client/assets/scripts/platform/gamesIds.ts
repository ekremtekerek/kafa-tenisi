/**
 * Play Games Services ids (project 384659394855). The achievements come from
 * tools/play-games-achievements.mjs (imported in Play Console); the
 * leaderboards were made in Play Console. An empty map turns that part off.
 *
 * Achievement keys are "<stat>:<step>" (meta/progress.ts ACHIEVEMENTS, step 0-based).
 */
export const ACHIEVEMENT_IDS: Readonly<Record<string, string>> = {
  'matches:0': 'CgkIp6Ly-5gLEAIQFA', // Play 5 matches
  'matches:1': 'CgkIp6Ly-5gLEAIQIQ', // Play 25 matches
  'matches:2': 'CgkIp6Ly-5gLEAIQCA', // Play 100 matches
  'matches:3': 'CgkIp6Ly-5gLEAIQHA', // Play 500 matches
  'wins:0': 'CgkIp6Ly-5gLEAIQEg', // Win 3 matches
  'wins:1': 'CgkIp6Ly-5gLEAIQBg', // Win 20 matches
  'wins:2': 'CgkIp6Ly-5gLEAIQFw', // Win 75 matches
  'wins:3': 'CgkIp6Ly-5gLEAIQDQ', // Win 300 matches
  'points:0': 'CgkIp6Ly-5gLEAIQEQ', // Score 25 points
  'points:1': 'CgkIp6Ly-5gLEAIQEw', // Score 150 points
  'points:2': 'CgkIp6Ly-5gLEAIQFQ', // Score 600 points
  'points:3': 'CgkIp6Ly-5gLEAIQDw', // Score 2500 points
  'packs:0': 'CgkIp6Ly-5gLEAIQAw', // Open your first pack
  'packs:1': 'CgkIp6Ly-5gLEAIQDA', // Open 10 packs
  'packs:2': 'CgkIp6Ly-5gLEAIQCw', // Open 40 packs
  'packs:3': 'CgkIp6Ly-5gLEAIQCg', // Open 150 packs
  'upgrades:0': 'CgkIp6Ly-5gLEAIQHQ', // Upgrade a character
  'upgrades:1': 'CgkIp6Ly-5gLEAIQBQ', // Upgrade 10 times
  'upgrades:2': 'CgkIp6Ly-5gLEAIQAg', // Upgrade 30 times
  'upgrades:3': 'CgkIp6Ly-5gLEAIQBA', // Upgrade 70 times
  'chars:0': 'CgkIp6Ly-5gLEAIQGg', // Collect 4 characters
  'chars:1': 'CgkIp6Ly-5gLEAIQEA', // Collect 5 characters
  'chars:2': 'CgkIp6Ly-5gLEAIQFg', // Collect 6 characters
  'chars:3': 'CgkIp6Ly-5gLEAIQBw', // Collect 8 characters
  'level:0': 'CgkIp6Ly-5gLEAIQGw', // Reach level 3
  'level:1': 'CgkIp6Ly-5gLEAIQHg', // Reach level 8
  'level:2': 'CgkIp6Ly-5gLEAIQIA', // Reach level 15
  'level:3': 'CgkIp6Ly-5gLEAIQHw', // Reach level 30
  'trophies:0': 'CgkIp6Ly-5gLEAIQGA', // Reach 100 trophies
  'trophies:1': 'CgkIp6Ly-5gLEAIQGQ', // Reach 500 trophies
  'trophies:2': 'CgkIp6Ly-5gLEAIQDg', // Reach 1500 trophies
  'trophies:3': 'CgkIp6Ly-5gLEAIQCQ', // Reach 3000 trophies
};

export const LEADERBOARD_IDS: Readonly<Partial<Record<'trophies' | 'wins', string>>> = {
  trophies: 'CgkIp6Ly-5gLEAIQIg',
  wins: 'CgkIp6Ly-5gLEAIQIw',
};
