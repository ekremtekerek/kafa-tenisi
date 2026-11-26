import { Color, Graphics, Label, Layers, Node, UITransform } from 'cc';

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

export function circle(name: string, parent: Node, r: number, fill: Color, stroke?: Color, lineWidth = 0): Node {
  const g = makeGraphics(name, parent);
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

export function roundRect(name: string, parent: Node, w: number, h: number, r: number, fill: Color, stroke?: Color, lineWidth = 0): Node {
  const g = makeGraphics(name, parent);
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
