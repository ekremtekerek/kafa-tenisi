import { Color, Graphics, Label, Node, UITransform, Vec2 } from 'cc';
import { type IconName, hex, icon, makeGraphics, makeNode } from '../draw';
import { fit } from './screen';
import { type ButtonGroup, type UiButton, text } from './widgets';

/**
 * Lobby kit in the genre's "2D that looks 3D" language (docs/GORSEL-DIL.md):
 * dark slate bodies under a near-black outline, light from the top, painted
 * 3D icons that overhang their frame, white outlined caps captions, lime CTA.
 * Shapes are drawn once; pressing only moves the face node.
 */
export const Kit = {
  outline: hex('#0E0F12'),
  slateTop: hex('#3A3E49'),
  slate: hex('#2A2D35'),
  slateLow: hex('#1E2026'),
  rim: hex('#565B68'),
  lime: hex('#8BE428'),
  limeTop: hex('#B4F45A'),
  limeLow: hex('#4CA80E'),
  amber: hex('#FFC21A'),
  amberTop: hex('#FFE07A'),
  amberLow: hex('#E07A00'),
  adBlue: hex('#1FA2FF'),
  adBlueTop: hex('#7CD0FF'),
  adBlueLow: hex('#0A64C8'),
  alert: hex('#E8283C'),
  count: hex('#38C21B'),
  coin: hex('#FFD23F'),
  gem: hex('#5BE3FF'),
  xp: hex('#A55CFF'),
} as const;

export interface Tone {
  top: Color;
  mid: Color;
  low: Color;
}
export const Tones = {
  slate: { top: Kit.slateTop, mid: Kit.slate, low: Kit.slateLow },
  lime: { top: Kit.limeTop, mid: Kit.lime, low: Kit.limeLow },
  amber: { top: Kit.amberTop, mid: Kit.amber, low: Kit.amberLow },
  ad: { top: Kit.adBlueTop, mid: Kit.adBlue, low: Kit.adBlueLow },
} satisfies Record<string, Tone>;

/** Bottom step of 3D blocks, px. */
export const STEP = 7;
const LINE = 5;

/**
 * A lit block: outline, darker bottom step, body, soft top band (light from
 * above) and a thin rim highlight along the top edge.
 */
export function block(g: Graphics, w: number, h: number, tone: Tone, r = 18, step = STEP): void {
  const x = -w / 2;
  const y = -h / 2;
  g.fillColor = Kit.outline;
  g.roundRect(x - LINE, y - LINE - step, w + LINE * 2, h + LINE * 2 + step, r + LINE);
  g.fill();
  g.fillColor = tone.low;
  g.roundRect(x, y - step, w, h, r);
  g.fill();
  g.fillColor = tone.mid;
  g.roundRect(x, y, w, h, r);
  g.fill();
  g.fillColor = tone.top;
  g.roundRect(x + 3, y + h * 0.5, w - 6, h * 0.5 - 3, Math.max(4, r - 3));
  g.fill();
  g.fillColor = tone.mid;
  g.roundRect(x + 3, y + h * 0.42, w - 6, h * 0.3, Math.max(4, r - 6));
  g.fill();
  // Specular strip near the top edge.
  g.fillColor = hex('#FFFFFF', 70);
  g.roundRect(x + r * 0.6, y + h - 9, w - r * 1.2, 4, 2);
  g.fill();
}

/** White caps caption with a dark outline and a drop shadow. */
export function caption(parent: Node, s: string, size: number, maxW: number, color: Color = Color.WHITE): Label {
  const l = fit(text('Caption', parent, s, size, color), maxW);
  l.outlineColor = Kit.outline;
  l.outlineWidth = Math.max(3, Math.round(size / 7));
  l.enableShadow = true;
  l.shadowColor = hex('#000000', 150);
  l.shadowOffset = new Vec2(0, -Math.max(2, Math.round(size / 12)));
  return l;
}

function pressable(group: ButtonGroup, parent: Node, name: string, w: number, h: number, tone: Tone, onTap: () => void, r = 18): UiButton & { body: Graphics } {
  const node = makeNode(name, parent, w, h);
  // The step stays put; the face (body, icon, caption) sinks on press.
  const base = makeGraphics('Step', node);
  base.fillColor = Kit.outline;
  base.roundRect(-w / 2 - LINE, -h / 2 - LINE - STEP, w + LINE * 2, h + LINE * 2, r + LINE);
  base.fill();
  base.fillColor = tone.low;
  base.roundRect(-w / 2, -h / 2 - STEP, w, h, r);
  base.fill();
  const face = makeNode('Face', node, w, h);
  const body = makeGraphics('Body', face);
  block(body, w, h, tone, r, 0);
  const l = makeNode('NoLabel', face).addComponent(Label);
  l.string = '';
  const b = group.add({ node, face, label: l, w, h, onTap, enabled: true });
  return Object.assign(b, { body });
}

/**
 * Side/bottom bar button: slate block, painted icon overhanging the top,
 * caption across the lower part.
 */
export function slateButton(group: ButtonGroup, parent: Node, iconName: IconName | null, label: string, w: number, h: number, onTap: () => void, iconSize = h * 0.95, textSize = Math.round(h * 0.25)): UiButton {
  const b = pressable(group, parent, 'Slate_' + (iconName ?? 'custom'), w, h, Tones.slate, onTap, 16);
  if (iconName) icon(iconName, b.face, iconSize).setPosition(0, h * 0.5 - iconSize * 0.05);
  // Up to two lines (long translations), shrinking if still too long.
  const c = caption(b.face, twoLines(label.toLocaleUpperCase(), textSize, w - 14), textSize, w - 14);
  // We break lines ourselves (between words): Cocos' wrapper splits words at
  // accented letters (Ü, Ç…). A single long word shrinks instead.
  c.enableWrapText = false;
  c.lineHeight = Math.round(c.fontSize * 1.02);
  c.node.getComponent(UITransform)!.setContentSize(w - 14, h * 0.62);
  c.verticalAlign = Label.VerticalAlign.CENTER;
  c.node.setPosition(0, -h * 0.17);
  return b;
}

/** Splits a caption at the space nearest its middle when it is too wide for one line. */
export function twoLines(s: string, size: number, maxW: number): string {
  const words = s.trim().split(/\s+/);
  if (words.length < 2 || s.length * size * 0.62 <= maxW) return s;
  let best = 1;
  let bestDiff = Infinity;
  for (let i = 1; i < words.length; i++) {
    const d = Math.abs(words.slice(0, i).join(' ').length - words.slice(i).join(' ').length);
    if (d < bestDiff) {
      bestDiff = d;
      best = i;
    }
  }
  return words.slice(0, best).join(' ') + '\n' + words.slice(best).join(' ');
}

/** Big call-to-action (lime by default) with an overhanging icon on the left. */
export function ctaButton(group: ButtonGroup, parent: Node, iconName: IconName, label: string, w: number, h: number, onTap: () => void, tone: Tone = Tones.lime): UiButton {
  const b = pressable(group, parent, 'Cta', w, h, tone, onTap, 20);
  const ic = icon(iconName, b.face, h * 1.25);
  ic.setPosition(-w / 2 + h * 0.42, h * 0.1);
  ic.angle = 8;
  const c = caption(b.face, label.toLocaleUpperCase(), Math.round(h * 0.46), w - h * 1.05);
  c.node.setPosition(h * 0.42, 2);
  return b;
}

/** Plain button with a caption (pop-ups, cards). */
export function textButton(group: ButtonGroup, parent: Node, label: string, w: number, h: number, tone: Tone, onTap: () => void): UiButton {
  const b = pressable(group, parent, 'Btn', w, h, tone, onTap, 16);
  const c = caption(b.face, label, Math.round(h * 0.46), w - 16);
  c.node.setPosition(0, 1);
  return Object.assign(b, { label: c });
}

/** Round dark icon button (settings, inbox, achievements). */
export function roundButton(group: ButtonGroup, parent: Node, iconName: IconName, d: number, onTap: () => void): UiButton {
  const node = makeNode('Round_' + iconName, parent, d, d);
  const g = makeGraphics('Ring', node);
  const r = d / 2;
  g.fillColor = Kit.outline;
  g.circle(0, -3, r + 4);
  g.fill();
  g.fillColor = Kit.slateLow;
  g.circle(0, -3, r);
  g.fill();
  g.fillColor = Kit.slate;
  g.circle(0, 0, r - 1);
  g.fill();
  g.fillColor = Kit.slateTop;
  g.circle(0, r * 0.18, r * 0.78);
  g.fill();
  const face = makeNode('Face', node, d, d);
  icon(iconName, face, d * 0.78);
  const l = makeNode('NoLabel', face).addComponent(Label);
  l.string = '';
  return group.add({ node, face, label: l, w: d, h: d, onTap, enabled: true });
}

/**
 * Currency pill: dark pill, big icon overhanging the left end, coloured
 * value, optional green "+" square on the right (shop shortcut).
 */
export function currencyPill(group: ButtonGroup, parent: Node, iconName: IconName, color: Color, w: number, h: number, onPlus: (() => void) | null): { node: Node; value: Label; width: number } {
  const node = makeNode('Pill_' + iconName, parent, w, h);
  const g = makeGraphics('Bg', node);
  g.fillColor = Kit.outline;
  g.roundRect(-w / 2 - 4, -h / 2 - 4, w + 8, h + 8, 12);
  g.fill();
  g.fillColor = Kit.slateLow;
  g.roundRect(-w / 2, -h / 2, w, h, 9);
  g.fill();
  g.fillColor = Kit.slate;
  g.roundRect(-w / 2, -h / 2 + 4, w, h - 4, 9);
  g.fill();
  const ic = icon(iconName, node, h * 1.55);
  ic.setPosition(-w / 2 + 4, 2);
  const plusW = onPlus ? h + 4 : 0;
  const value = caption(node, '0', Math.round(h * 0.56), w - h * 0.7 - plusW, color);
  value.node.setPosition(h * 0.35 - plusW / 2, 1);
  if (onPlus) {
    const p = pressable(group, node, 'Plus', h - 4, h - 4, Tones.lime, onPlus, 7);
    p.node.setPosition(w / 2 - h / 2 + 2, 2);
    const pg = makeGraphics('Cross', p.face);
    const a = h * 0.3;
    const t = h * 0.11;
    pg.fillColor = Kit.outline;
    pg.rect(-a - 3, -t - 3, a * 2 + 6, t * 2 + 6);
    pg.rect(-t - 3, -a - 3, t * 2 + 6, a * 2 + 6);
    pg.fill();
    pg.fillColor = Color.WHITE;
    pg.rect(-a, -t, a * 2, t * 2);
    pg.rect(-t, -a, t * 2, a * 2);
    pg.fill();
  }
  return { node, value, width: w };
}

/** Speech-bubble badge for the top-right corner of a button: "!" or a count. */
export function badge(parent: Node, x: number, y: number, s: string, color: Color = Kit.alert, size = 40): Node {
  const n = makeNode('Badge', parent, size, size);
  n.setPosition(x, y);
  const g = makeGraphics('Bubble', n);
  const r = size / 2;
  g.fillColor = Kit.outline;
  g.roundRect(-r - 4, -r - 4, size + 8, size + 8, 10);
  g.moveTo(-r * 0.6, -r - 2);
  g.lineTo(-r * 0.6, -r - 16);
  g.lineTo(-r * 0.05, -r - 2);
  g.close();
  g.fill();
  g.fillColor = color;
  g.roundRect(-r, -r, size, size, 7);
  g.moveTo(-r * 0.5, -r + 1);
  g.lineTo(-r * 0.5, -r - 10);
  g.lineTo(-r * 0.1, -r + 1);
  g.close();
  g.fill();
  g.fillColor = hex('#FFFFFF', 80);
  g.roundRect(-r + 4, r - 10, size - 8, 5, 2);
  g.fill();
  const l = caption(n, s, Math.round(size * 0.62), size + 10);
  l.node.setPosition(0, 1);
  return n;
}

/**
 * Side-column button: icon on the left (slightly overhanging), caption on the
 * right in up to two lines. Fixed height, so stacked buttons never overlap.
 */
export function sideButton(group: ButtonGroup, parent: Node, iconName: IconName, label: string, w: number, h: number, onTap: () => void): UiButton {
  const b = pressable(group, parent, 'Side_' + iconName, w, h, Tones.slate, onTap, 16);
  const s = h * 1.15;
  icon(iconName, b.face, s).setPosition(-w / 2 + s * 0.38, 2);
  const size = Math.round(h * 0.3);
  const capW = w - s * 0.85 - 10;
  const c = caption(b.face, twoLines(label.toLocaleUpperCase(), size, capW), size, capW);
  c.enableWrapText = false;
  c.lineHeight = Math.round(c.fontSize * 1.02);
  c.node.getComponent(UITransform)!.setContentSize(capW, h - 8);
  c.node.setPosition(-w / 2 + s * 0.85 + capW / 2, 0);
  return b;
}

/**
 * A short paragraph: words wrapped by us (Cocos splits words at accented
 * letters), up to `lines` lines, shrinking only if it still does not fit.
 */
export function paragraph(parent: Node, s: string, size: number, maxW: number, lines = 3, color: Color = Color.WHITE): Label {
  const c = caption(parent, wrapWords(s, size, maxW), size, maxW, color);
  c.enableWrapText = false;
  c.lineHeight = Math.round(size * 1.12);
  c.node.getComponent(UITransform)!.setContentSize(maxW, Math.round(size * 1.15 * Math.max(lines, 1)));
  c.verticalAlign = Label.VerticalAlign.CENTER;
  return c;
}

/** Breaks text into lines between words for a label of width maxW (see paragraph). */
export function wrapWords(s: string, size: number, maxW: number): string {
  const perLine = Math.max(8, Math.floor(maxW / (size * 0.56)));
  const out: string[] = [];
  let cur = '';
  for (const w of s.trim().split(/\s+/)) {
    if (cur && (cur + ' ' + w).length > perLine) {
      out.push(cur);
      cur = w;
    } else cur = cur ? cur + ' ' + w : w;
  }
  if (cur) out.push(cur);
  return out.join('\n');
}
