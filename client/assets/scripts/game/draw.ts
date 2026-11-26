import { Color, Graphics, Label, Layers, Node, Sprite, SpriteFrame, Texture2D, UITransform } from 'cc';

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

export function makeNode(name: string, parent: Node, w = 0, h = 0): Node {
  const n = new Node(name);
  n.layer = LAYER;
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
  l.useSystemFont = true; // renders every script on the device (CJK, Arabic, Thai, Devanagari…)
  l.fontSize = o.size;
  l.lineHeight = Math.round(o.size * 1.2);
  l.color = o.color ?? Color.WHITE;
  l.isBold = o.bold ?? true;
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
 * Translucent shapes are sprites over tiny runtime-generated textures: alpha
 * blending of sprites is the engine's standard path on every platform, and
 * sprites sharing a texture batch into one draw call.
 */
const frames: { disc?: SpriteFrame; ring?: SpriteFrame; white?: SpriteFrame } = {};

function makeFrame(size: number, alphaAt: (x: number, y: number) => number): SpriteFrame {
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4;
      data[i] = 255;
      data[i + 1] = 255;
      data[i + 2] = 255;
      data[i + 3] = alphaAt(x, y);
    }
  }
  const tex = new Texture2D();
  tex.reset({ width: size, height: size, format: Texture2D.PixelFormat.RGBA8888 });
  tex.uploadData(data);
  tex.setFilters(Texture2D.Filter.LINEAR, Texture2D.Filter.LINEAR);
  const sf = new SpriteFrame();
  sf.texture = tex;
  return sf;
}

const TEX = 128;

/** Anti-aliased coverage of a disc / ring sampled at a pixel centre. */
function discAlpha(x: number, y: number, inner: number): number {
  const c = TEX / 2;
  const d = Math.sqrt((x + 0.5 - c) ** 2 + (y + 0.5 - c) ** 2);
  const outer = c - 1;
  const a = Math.min(1, Math.max(0, outer - d + 0.5)) * (inner > 0 ? Math.min(1, Math.max(0, d - inner + 0.5)) : 1);
  return Math.round(a * 255);
}

function discFrame(): SpriteFrame {
  return (frames.disc ??= makeFrame(TEX, (x, y) => discAlpha(x, y, 0)));
}

function ringFrame(): SpriteFrame {
  return (frames.ring ??= makeFrame(TEX, (x, y) => discAlpha(x, y, TEX / 2 - 1 - 6)));
}

function whiteFrame(): SpriteFrame {
  return (frames.white ??= makeFrame(4, () => 255));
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
  return spriteNode(name, parent, r * 2, r * 2, discFrame(), color);
}

/** Translucent-safe ring (outline ~5% of the radius). */
export function ring(name: string, parent: Node, r: number, color: Color): Node {
  return spriteNode(name, parent, r * 2, r * 2, ringFrame(), color);
}

/** Translucent-safe rectangle centred on the node. */
export function rect(name: string, parent: Node, w: number, h: number, color: Color): Node {
  return spriteNode(name, parent, w, h, whiteFrame(), color);
}
