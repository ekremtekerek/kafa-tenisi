import { Color, Graphics, Label, Layers, Node, Sprite, SpriteFrame, TTFFont, UITransform, resources } from 'cc';

/**
 * Node factories. Every shape is drawn ONCE into a Graphics component and then
 * only moved/rotated, so a frame costs transforms, never geometry rebuilds.
 */

const LAYER = Layers.Enum.UI_2D;

export function hex(h: string, a = 255): Color {
  const c = new Color();
  Color.fromHEX(c, h);
  c.a = a;
  return c;
}

/**
 * Hidden nodes stay ACTIVE but move to a layer the camera does not render.
 * Reason: on native (Cocos 3.8.8, Android) a Graphics that was drawn, then
 * deactivated and reactivated, renders nothing. Never toggle `active` on
 * anything that contains Graphics: use setShown().
 */
export const HIDDEN_LAYER = 1 << 19;
const selfHidden = new WeakSet<Node>();

function applyLayer(n: Node, parentHidden: boolean): void {
  const hidden = parentHidden || selfHidden.has(n);
  n.layer = hidden ? HIDDEN_LAYER : LAYER;
  const kids = n.children;
  for (let i = 0; i < kids.length; i++) applyLayer(kids[i], hidden);
}

export function setShown(n: Node, v: boolean): void {
  if (v) selfHidden.delete(n);
  else selfHidden.add(n);
  applyLayer(n, !!n.parent && n.parent.layer === HIDDEN_LAYER);
}

/** True when the node and all its ancestors are shown. */
export function isShown(n: Node): boolean {
  return n.layer !== HIDDEN_LAYER;
}

export function makeNode(name: string, parent: Node, w = 0, h = 0): Node {
  const n = new Node(name);
  // Inherit the parent's visibility so children of hidden screens stay hidden.
  n.layer = parent.layer === HIDDEN_LAYER ? HIDDEN_LAYER : LAYER;
  const t = n.addComponent(UITransform);
  t.setContentSize(w, h);
  parent.addChild(n);
  return n;
}

export function makeGraphics(name: string, parent: Node): Graphics {
  return makeNode(name, parent).addComponent(Graphics);
}

export function circle(name: string, parent: Node, r: number, fillIn: Color, strokeIn?: Color, lineWidth = 0): Node {
  const g = makeGraphics(name, parent);
  const fill = fillIn;
  const stroke = strokeIn;
  g.fillColor = fill;
  g.circle(0, 0, r);
  g.fill();
  if (stroke && lineWidth > 0) {
    g.lineWidth = lineWidth;
    g.strokeColor = stroke;
    g.circle(0, 0, r);
    g.stroke();
  }
  return g.node;
}

export function roundRect(name: string, parent: Node, w: number, h: number, r: number, fillIn: Color, strokeIn?: Color, lineWidth = 0): Node {
  const g = makeGraphics(name, parent);
  const fill = fillIn;
  const stroke = strokeIn;
  g.fillColor = fill;
  g.roundRect(-w / 2, -h / 2, w, h, r);
  g.fill();
  if (stroke && lineWidth > 0) {
    g.lineWidth = lineWidth;
    g.strokeColor = stroke;
    g.roundRect(-w / 2, -h / 2, w, h, r);
    g.stroke();
  }
  g.node.getComponent(UITransform)!.setContentSize(w, h);
  return g.node;
}

/**
 * Game font (Luckiest Guy, Apache-2.0) for locales whose every letter it has.
 * Checked glyph by glyph (tools: docs/ekran/font-karsilastirma.png): it covers
 * Turkish and Polish; other scripts (Cyrillic, Arabic, CJK, Thai, Devanagari,
 * Vietnamese) stay on the system font so no word is ever drawn half-and-half.
 */
const GAME_FONT_LOCALES = new Set(['tr', 'en', 'de', 'fr', 'es', 'pt', 'it', 'pl', 'nl', 'id']);
let gameFont: TTFFont | null = null;

export function loadGameFont(locale: string): Promise<void> {
  if (!GAME_FONT_LOCALES.has(locale)) return Promise.resolve();
  return new Promise((resolve) => {
    resources.load('fonts/LuckiestGuy', TTFFont, (err, f) => {
      if (!err && f) gameFont = f;
      resolve(); // the system font is a safe fallback
    });
  });
}

export interface LabelOpts {
  size: number;
  color?: Color;
  bold?: boolean;
  outline?: Color;
  outlineWidth?: number;
  /** CHAR cache: glyph atlas shared by all labels, ideal for text that changes often (score, timer). */
  dynamic?: boolean;
}

export function label(name: string, parent: Node, text: string, o: LabelOpts): Label {
  const n = makeNode(name, parent);
  const l = n.addComponent(Label);
  if (gameFont) {
    l.useSystemFont = false;
    l.font = gameFont;
  } else {
    l.useSystemFont = true; // renders every script on the device (CJK, Arabic, Thai, Devanagari…)
  }
  // Luckiest Guy draws smaller than the system font at the same size: compensate.
  const size = gameFont ? Math.round(o.size * 1.18) : o.size;
  l.fontSize = size;
  l.lineHeight = Math.round(size * 1.2);
  l.color = o.color ?? Color.WHITE;
  l.isBold = gameFont ? false : (o.bold ?? true);
  l.horizontalAlign = Label.HorizontalAlign.CENTER;
  l.verticalAlign = Label.VerticalAlign.CENTER;
  l.overflow = Label.Overflow.NONE;
  if (o.outline) {
    l.enableOutline = true;
    l.outlineColor = o.outline;
    l.outlineWidth = o.outlineWidth ?? 3;
  }
  if (o.dynamic) l.cacheMode = Label.CacheMode.CHAR;
  l.string = text;
  return l;
}

// ---------------------------------------------------------------- sprites

/**
 * Translucent shapes are sprites tinted from three tiny white PNG assets
 * (resources/ui, made by tools/gen-ui-textures.mjs). Sprites with alpha are
 * the engine's standard path on every platform, and they batch.
 */
const frames: { disc: SpriteFrame | null; ring: SpriteFrame | null; white: SpriteFrame | null } = { disc: null, ring: null, white: null };

/** Toon-shaded icons rendered by tools/blender/icons.py (resources/icons). */
/** Painted icon set (tools/art/icons-gen.mjs): one style family. */
export const ICONS = ['coin', 'gem', 'trophy', 'star', 'ball', 'chest', 'lock', 'shield', 'cards', 'gear', 'gift', 'medal', 'noads', 'crown', 'shop', 'calendar', 'video', 'news', 'friends', 'powers', 'quests', 'wheel', 'coach', 'team', 'album', 'career', 'play', 'energy', 'chat', 'spd', 'jmp', 'pwr', 'size', 'pack0', 'pack1', 'pack2', 'pack3', 'coins', 'gems', 'pass', 'league', 'pw1', 'pw2', 'pw3', 'pw4', 'pw5', 'pw6', 'arena', 'scratch', 'event'] as const;
export type IconName = (typeof ICONS)[number];
const iconFrames = new Map<IconName, SpriteFrame>();

/** Must be awaited once at boot, before any disc/ring/rect is created. */
export function loadUiFrames(): Promise<void> {
  const names = ['disc', 'ring', 'white'] as const;
  return Promise.all(
    names.map(
      (n) =>
        new Promise<void>((resolve, reject) => {
          resources.load(`ui/${n}/spriteFrame`, SpriteFrame, (err, sf) => {
            if (err || !sf) reject(err ?? new Error(n));
            else {
              frames[n] = sf;
              resolve();
            }
          });
        }),
    ),
  )
    .then(() =>
      Promise.all(
        ICONS.map(
          (n) =>
            new Promise<void>((resolve) => {
              resources.load(`icons/${n}/spriteFrame`, SpriteFrame, (err, sf) => {
                if (!err && sf) iconFrames.set(n, sf);
                resolve(); // a missing icon must never block the game
              });
            }),
        ),
      ),
    )
    .then(() => undefined);
}

/** Painted backgrounds (AI art, JPG in resources/bg); null when missing. */
export type BackdropName = 'lobby' | 'lobbyblur' | 'arena' | 'arena1' | 'arena2' | 'arena3';
const backdrops = new Map<BackdropName, SpriteFrame>();

export function loadBackdrops(): Promise<void> {
  const names: BackdropName[] = ['lobby', 'lobbyblur', 'arena'];
  return Promise.all(
    names.map(
      (n) =>
        new Promise<void>((resolve) =>
          resources.load(`bg/${n}/spriteFrame`, SpriteFrame, (err, sf) => {
            if (!err && sf) backdrops.set(n, sf);
            resolve();
          }),
        ),
    ),
  ).then(() => undefined);
}

/** Loads one backdrop on demand (stadium tiers): resolves null if missing. */
export function loadBackdrop(name: BackdropName): Promise<SpriteFrame | null> {
  const have = backdrops.get(name);
  if (have) return Promise.resolve(have);
  return new Promise((resolve) =>
    resources.load(`bg/${name}/spriteFrame`, SpriteFrame, (err, sf) => {
      if (!err && sf) backdrops.set(name, sf);
      resolve(err ? null : sf);
    }),
  );
}

/** A backdrop sprite node (size set by the caller), or null if not loaded. */
export function backdrop(name: BackdropName, parent: Node): Node | null {
  const f = backdrops.get(name);
  if (!f) return null;
  return spriteNode('Backdrop_' + name, parent, 16, 9, f, Color.WHITE);
}

/** Square icon sprite of the given size (px); empty node if the asset is missing. */
export function icon(name: IconName, parent: Node, size: number): Node {
  const f = iconFrames.get(name);
  if (!f) return makeNode('Icon_' + name, parent, size, size);
  const n = spriteNode('Icon_' + name, parent, size, size, f, Color.WHITE);
  // Icons are padded squares (tools/art/ingest.mjs): auto-trim would squash wide art.
  n.getComponent(Sprite)!.trim = false;
  return n;
}

function frame(n: keyof typeof frames): SpriteFrame {
  const f = frames[n];
  if (!f) throw new Error(`UI frame '${n}' not loaded: call loadUiFrames() first`);
  return f;
}

function spriteNode(name: string, parent: Node, w: number, h: number, frame: SpriteFrame, color: Color): Node {
  const n = makeNode(name, parent, w, h);
  const sp = n.addComponent(Sprite);
  sp.sizeMode = Sprite.SizeMode.CUSTOM;
  sp.spriteFrame = frame;
  n.getComponent(UITransform)!.setContentSize(w, h);
  sp.color = color;
  return n;
}

/** Translucent-safe filled disc of radius r. */
export function disc(name: string, parent: Node, r: number, color: Color): Node {
  return spriteNode(name, parent, r * 2, r * 2, frame('disc'), color);
}

/** Translucent-safe ring (outline ~5% of the radius). */
export function ring(name: string, parent: Node, r: number, color: Color): Node {
  return spriteNode(name, parent, r * 2, r * 2, frame('ring'), color);
}

/** Translucent-safe rectangle centred on the node. */
export function rect(name: string, parent: Node, w: number, h: number, color: Color): Node {
  return spriteNode(name, parent, w, h, frame('white'), color);
}
