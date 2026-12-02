import { sys } from 'cc';
import { t } from '../i18n/i18n';

/**
 * Players this phone has blocked (App Store rule 1.2: users can block abusive
 * users). Kept on the device by nickname key: a blocked player's name is shown
 * as "Blocked player" everywhere and their quick-chat messages are hidden.
 */
const KEY = 'kt.blocked';
const MAX = 500;

/** Same folding as the server's nameKey(): "Ali", "ALİ", "alı" are one name. */
export function nameKey(name: string): string {
  return name.normalize('NFKC').replace(/[İIı]/g, 'i').toLowerCase();
}

let cache: string[] | null = null;

function load(): string[] {
  if (cache) return cache;
  try {
    const v = JSON.parse(sys.localStorage.getItem(KEY) ?? '[]') as unknown;
    cache = Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    cache = [];
  }
  return cache;
}

function save(list: string[]): void {
  cache = list.slice(-MAX);
  sys.localStorage.setItem(KEY, JSON.stringify(cache));
}

export function isBlocked(name: string): boolean {
  return !!name && load().includes(nameKey(name));
}

export function block(name: string): void {
  const k = nameKey(name);
  if (!k || load().includes(k)) return;
  save([...load(), k]);
}

export function unblock(name: string): void {
  const k = nameKey(name);
  save(load().filter((x) => x !== k));
}

/** The name to show for another player: hidden when blocked. */
export function shownName(name: string): string {
  return isBlocked(name) ? t('mod.blockedPlayer') : name;
}
