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
  return current;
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
