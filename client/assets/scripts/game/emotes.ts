import { t } from '../i18n/i18n';
import { EMOJIS, LINES, isEmoji } from '../net/quickchat';

export { EMOJIS, LINES, isEmoji };
export { answer as botAnswers, reactToPoint as botReactsToPoint } from '../net/quickchat';

/** What a bubble shows for emote `e` ('' for unknown ids from newer builds). */
export function emoteText(e: number): string {
  if (isEmoji(e)) return EMOJIS[e];
  const line = LINES[e - EMOJIS.length];
  return line ? t(`emote.${line}`) : '';
}
