import { JsonAsset, resources, sys } from 'cc';
import { FALLBACK_LOCALE, format, isRtl, resolveLocale } from './locale';

type Dict = Readonly<Record<string, string>>;

let current = FALLBACK_LOCALE as string;
let dict: Dict = {};
let fallback: Dict = {};

function loadJson(locale: string): Promise<Dict> {
  return new Promise((resolve) => {
    resources.load(`i18n/${locale}`, JsonAsset, (err, asset) => {
      resolve(err || !asset ? {} : (asset.json as Dict));
    });
  });
}

/** Loads only the device language (+ English as a safety net for missing keys). */
export async function initI18n(override?: string): Promise<string> {
  current = resolveLocale(override ?? sys.languageCode);
  const [d, f] = await Promise.all([loadJson(current), current === FALLBACK_LOCALE ? Promise.resolve({}) : loadJson(FALLBACK_LOCALE)]);
  dict = d;
  fallback = current === FALLBACK_LOCALE ? d : f;
  useLocaleCase(current);
  return current;
}

const nativeUpper = String.prototype.toLocaleUpperCase;

/**
 * Turkish / Azerbaijani capitals: "i" -> "İ" (not "I"). The native JS engine on
 * phones may lack locale case data, so `toLocaleUpperCase()` gave "RAKIP" for
 * "Rakip". Every title in the UI calls it without a locale; we make that call
 * follow the game language instead of touching each of them.
 */
function useLocaleCase(locale: string): void {
  const dotted = /^(tr|az)\b/.test(locale);
  String.prototype.toLocaleUpperCase = function (this: string, ...locales: unknown[]): string {
    if (locales.length === 0 && dotted) return String(this).replace(/i/g, 'İ').toUpperCase();
    return nativeUpper.apply(this, locales as []);
  };
}

export function t(key: string, params?: Readonly<Record<string, string | number>>): string {
  return format(dict[key] ?? fallback[key] ?? key, params);
}

export function currentLocale(): string {
  return current;
}

export function currentIsRtl(): boolean {
  return isRtl(current);
}
