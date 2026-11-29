/**
 * Quick-chat ids (engine independent: used by the game, bots and the server).
 * Ids travel over the network, so the order is fixed (append only).
 *   0..11  emojis (taunts, joy, sadness, anger)
 *   12..17 lines (translated on the receiving phone)
 */
export const EMOJIS = ['😂', '😎', '🤫', '😴', '🤡', '😡', '😭', '😱', '👏', '🔥', '💪', '🥳'] as const;
export const LINES = ['nice', 'lucky', 'thatsit', 'oops', 'comeon', 'gg'] as const;
export const EMOTE_COUNT = EMOJIS.length + LINES.length;

export const isEmoji = (e: number) => e >= 0 && e < EMOJIS.length;

const id = (s: (typeof EMOJIS)[number]) => EMOJIS.indexOf(s);
const line = (s: (typeof LINES)[number]) => EMOJIS.length + LINES.indexOf(s);

const SCORED = [id('😂'), id('😎'), id('🤫'), id('🔥'), id('🥳'), id('💪'), line('thatsit'), line('comeon')];
const CONCEDED = [id('😡'), id('😭'), id('😱'), id('👏'), line('lucky'), line('nice'), line('oops')];
const REPLY_TAUNT = [id('😴'), id('😂'), id('🤡'), id('😎'), line('comeon')];
const REPLY_KIND = [id('👏'), id('💪'), id('😎'), line('gg')];
const HELLO = [id('💪'), id('😎'), id('🔥'), line('comeon')];
const WON = [id('😂'), id('🥳'), id('😎'), line('gg')];
const LOST = [id('😭'), id('👏'), id('😡'), line('gg'), line('lucky')];
const TAUNTS = new Set([id('😂'), id('😎'), id('🤫'), id('😴'), id('🤡'), line('lucky'), line('thatsit')]);

const pick = (a: number[], r: () => number) => a[Math.floor(r() * a.length)];

/** A bot's reaction to a point it scored or conceded (-1 = stays quiet). */
export function reactToPoint(scored: boolean, r: () => number = Math.random): number {
  if (r() > 0.4) return -1;
  return pick(scored ? SCORED : CONCEDED, r);
}

/** A bot's answer to someone's emote (-1 = ignores it). Taunts get taunts back. */
export function answer(e: number, r: () => number = Math.random): number {
  if (r() > 0.55) return -1;
  return pick(TAUNTS.has(e) ? REPLY_TAUNT : REPLY_KIND, r);
}

/** Some players greet at kickoff. */
export function hello(r: () => number = Math.random): number {
  return r() < 0.25 ? pick(HELLO, r) : -1;
}

/** ... and say something when it is over. */
export function farewell(won: boolean, r: () => number = Math.random): number {
  return r() < 0.5 ? pick(won ? WON : LOST, r) : -1;
}
