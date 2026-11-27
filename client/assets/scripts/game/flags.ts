import { JsonAsset, Node, Rect, Sprite, SpriteFrame, Texture2D, UITransform, resources, sys } from 'cc';
import { makeNode } from './draw';

/**
 * Country flags from ONE atlas (resources/flags, built by tools/art/flags-atlas.mjs
 * from flag-icons, MIT). Cells are 4:3.
 */
let tex: Texture2D | null = null;
let index = new Map<string, number>();
let cols = 16;
let cw = 64;
let ch = 48;
const frames = new Map<string, SpriteFrame>();

export function loadFlags(): Promise<void> {
  const json = new Promise<void>((resolve) =>
    resources.load('flags/flags', JsonAsset, (err, j) => {
      if (!err && j) {
        const d = j.json as { cols: number; w: number; h: number; codes: string[] };
        cols = d.cols;
        cw = d.w;
        ch = d.h;
        index = new Map(d.codes.map((c, i) => [c, i]));
      }
      resolve();
    }),
  );
  const img = new Promise<void>((resolve) =>
    resources.load('flags/flags/texture', Texture2D, (err, t) => {
      if (!err && t) tex = t;
      resolve();
    }),
  );
  return Promise.all([json, img]).then(() => undefined);
}

function frameOf(cc: string): SpriteFrame | null {
  const i = index.get(cc);
  if (!tex || i === undefined) return null;
  let f = frames.get(cc);
  if (!f) {
    f = new SpriteFrame();
    f.texture = tex;
    f.rect = new Rect((i % cols) * cw, Math.floor(i / cols) * ch, cw, ch);
    frames.set(cc, f);
  }
  return f;
}

/** A flag sprite `h` px tall (4:3); an empty node for unknown countries. */
export function flagNode(parent: Node, cc: string | undefined, h: number): Node {
  const w = Math.round((h * 4) / 3);
  const n = makeNode('Flag', parent, w, h);
  setFlag(n, cc);
  return n;
}

/** Changes the flag shown by a node made with flagNode. */
export function setFlag(n: Node, cc: string | undefined): void {
  const f = frameOf((cc ?? '').toLowerCase());
  let sp = n.getComponent(Sprite);
  if (!f) {
    if (sp) sp.enabled = false;
    return;
  }
  if (!sp) {
    sp = n.addComponent(Sprite);
    sp.sizeMode = Sprite.SizeMode.CUSTOM;
  }
  const size = n.getComponent(UITransform)!.contentSize;
  sp.spriteFrame = f;
  sp.enabled = true;
  n.getComponent(UITransform)!.setContentSize(size);
}

/** Language -> most likely country, when the device gives no region. */
const LANG_COUNTRY: Record<string, string> = {
  tr: 'tr', de: 'de', fr: 'fr', es: 'es', pt: 'br', it: 'it', pl: 'pl', nl: 'nl', id: 'id', ru: 'ru', uk: 'ua',
  ar: 'sa', hi: 'in', ja: 'jp', ko: 'kr', th: 'th', vi: 'vn', zh: 'cn', en: 'us',
};

/** The player's country from the device region (e.g. tr-TR -> 'tr'), else from the language. */
export function detectCountry(): string {
  try {
    const loc = Intl.DateTimeFormat().resolvedOptions().locale;
    const m = /[-_]([A-Za-z]{2})(?:$|[-_])/.exec(loc);
    if (m) return m[1].toLowerCase();
  } catch {
    // no Intl on this runtime
  }
  const lang = String(sys.languageCode || '').toLowerCase().slice(0, 2);
  return LANG_COUNTRY[lang] ?? 'xx';
}
