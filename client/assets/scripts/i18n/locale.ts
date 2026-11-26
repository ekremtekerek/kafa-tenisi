/**
 * Engine-independent locale resolution (unit-tested in Node).
 * Every visible string, including the game's own name, comes from the
 * device language: there is no hard-coded title anywhere.
 */

export const SUPPORTED_LOCALES = [
  'en', 'tr', 'de', 'fr', 'es', 'pt', 'it', 'ru', 'uk', 'pl',
  'nl', 'ar', 'hi', 'id', 'ja', 'ko', 'zh-Hans', 'zh-Hant', 'th', 'vi',
] as const;

export type Locale = (typeof SUPPORTED_LOCALES)[number];

export const FALLBACK_LOCALE: Locale = 'en';

const RTL = new Set<string>(['ar', 'he', 'fa', 'ur']);

/** Old/alternative ISO codes some devices still report. */
const ALIASES: Readonly<Record<string, string>> = {
  in: 'id',
  iw: 'he',
  nb: 'no',
  fil: 'tl',
};

/**
 * Maps whatever the platform reports ("tr-TR", "zh_TW", "zh-Hant-HK", "pt-BR",
 * "in") to one of the supported locales.
 */
export function resolveLocale(raw: string | null | undefined, supported: readonly string[] = SUPPORTED_LOCALES): string {
  if (!raw) return FALLBACK_LOCALE;
  const code = raw.replace(/_/g, '-').toLowerCase();
  const parts = code.split('-');
  let base = parts[0];
  base = ALIASES[base] ?? base;

  if (base === 'zh') {
    const traditional = parts.some((p) => p === 'hant' || p === 'tw' || p === 'hk' || p === 'mo');
    const wanted = traditional ? 'zh-Hant' : 'zh-Hans';
    if (supported.indexOf(wanted) >= 0) return wanted;
  }
  for (const s of supported) {
    if (s.toLowerCase() === code) return s;
  }
  for (const s of supported) {
    if (s.toLowerCase() === base) return s;
  }
  return FALLBACK_LOCALE;
}

export function isRtl(locale: string): boolean {
  return RTL.has(locale.split('-')[0]);
}

/** Replaces {name} placeholders. */
export function format(template: string, params?: Readonly<Record<string, string | number>>): string {
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (m, k: string) => (k in params ? String(params[k]) : m));
}
