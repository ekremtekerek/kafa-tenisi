import { t } from '../i18n/i18n';

/**
 * In-match quick chat: emojis and short lines. Ids travel over the network,
 * so the order is fixed (append only).
 *   0..11  emojis (taunts, joy, sadness, anger)
 *   12..17 lines (translated on the receiving phone)
 */
export const EMOJIS = ['😂', '😎', '🤫', '😴', '🤡', '😡', '😭', '😱', '👏', '🔥', '💪', '🥳'] as const;
export const LINES = ['nice', 'lucky', 'thatsit', 'oops', 'comeon', 'gg'] as const;
export const EMOTE_COUNT = EMOJIS.length + LINES.length;

export const isEmoji = (e: number) => e >= 0 && e < EMOJIS.length;

/** What a bubble shows for emote `e` ('' for unknown ids from newer builds). */
export function emoteText(e: number): string {
  if (isEmoji(e)) return EMOJIS[e];
  const line = LINES[e - EMOJIS.length];
  return line ? t(`emote.${line}`) : '';
}

const id = (s: string) => EMOJIS.indexOf(s as (typeof EMOJIS)[number]);
const line = (s: (typeof LINES)[number]) => EMOJIS.length + LINES.indexOf(s);

/** Bots answer like players do: gloat after scoring, sulk after conceding. */
const BOT_SCORED = [id('😂'), id('😎'), id('🤫'), id('🔥'), id('🥳'), line('thatsit'), line('comeon')];
const BOT_CONCEDED = [id('😡'), id('😭'), id('😱'), id('👏'), line('lucky'), line('nice')];
const BOT_REPLY_TAUNT = [id('😴'), id('😂'), id('🤡'), line('comeon')];
const BOT_REPLY_KIND = [id('👏'), id('💪'), line('gg')];

const TAUNTS = new Set([id('😂'), id('😎'), id('🤫'), id('😴'), id('🤡'), line('lucky'), line('thatsit')]);

const pick = (a: number[]) => a[Math.floor(Math.random() * a.length)];

/** A bot's reaction to a point (or -1 to stay quiet). */
export function botReactsToPoint(botScored: boolean): number {
  if (Math.random() > 0.45) return -1;
  return pick(botScored ? BOT_SCORED : BOT_CONCEDED);
}

/** A bot's answer to the player's emote (or -1). Taunts get taunts back. */
export function botAnswers(e: number): number {
  if (Math.random() > 0.6) return -1;
  return pick(TAUNTS.has(e) ? BOT_REPLY_TAUNT : BOT_REPLY_KIND);
}
