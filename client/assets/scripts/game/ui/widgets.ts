import { Color, Graphics, Label, Node, Vec3 } from 'cc';
import { type IconName, hex, icon, isShown, label, makeGraphics, makeNode } from '../draw';
import { BORDER, DEPTH, RADIUS, Styles, Theme, type ButtonStyle } from './theme';

/**
 * Chunky mobile-game widgets drawn with vectors (no textures yet): every
 * shape is drawn once; interaction only moves/scales nodes.
 */

/** Rounded box with dark border, bottom depth and a top highlight. */
export function chunkyBox(g: Graphics, w: number, h: number, face: Color, depth: Color, r = RADIUS, depthPx = DEPTH): void {
  const x = -w / 2;
  const y = -h / 2;
  // Outer border (includes the depth).
  g.fillColor = Theme.ink;
  g.roundRect(x - BORDER, y - BORDER - depthPx, w + BORDER * 2, h + BORDER * 2 + depthPx, r + BORDER);
  g.fill();
  g.fillColor = depth;
  g.roundRect(x, y - depthPx, w, h, r);
  g.fill();
  g.fillColor = face;
  g.roundRect(x, y, w, h, r);
  g.fill();
  // Top gloss.
  g.fillColor = hex('#FFFFFF', 60);
  g.roundRect(x + 8, y + h * 0.55, w - 16, h * 0.38, Math.min(r, h * 0.19));
  g.fill();
}

export function panel(name: string, parent: Node, w: number, h: number, face: Color = Theme.panel, depth: Color = Theme.inkSoft): Node {
  const n = makeNode(name, parent, w, h);
  chunkyBox(makeGraphics('Box', n), w, h, face, depth);
  return n;
}

export function text(name: string, parent: Node, s: string, size: number, color: Color = Theme.text, outline = true): Label {
  return label(name, parent, s, { size, color, outline: outline ? Theme.ink : undefined, outlineWidth: Math.max(3, Math.round(size / 9)) });
}

export interface UiButton {
  readonly node: Node;
  /** Moves down on press (the face, not the depth). */
  readonly face: Node;
  readonly label: Label;
  readonly w: number;
  readonly h: number;
  onTap: () => void;
  enabled: boolean;
}

/** Touch routing for buttons: press on down, fire on up-inside (like native buttons). */
export class ButtonGroup {
  /** Called for every fired button (UI click sound). */
  static onClick: (() => void) | null = null;
  private readonly buttons: UiButton[] = [];
  private pressed: UiButton | null = null;
  private pressedId = -1;
  private readonly tmp = new Vec3();

  add(b: UiButton): UiButton {
    this.buttons.push(b);
    return b;
  }

  /** x, y in canvas-centered coordinates; origin = canvas world position. Returns true if consumed. */
  down(id: number, x: number, y: number, origin: Vec3): boolean {
    const b = this.find(x, y, origin);
    if (!b) return false;
    this.pressed = b;
    this.pressedId = id;
    this.sink(b, true);
    return true;
  }

  move(id: number, x: number, y: number, origin: Vec3): void {
    if (!this.pressed || id !== this.pressedId) return;
    const inside = this.contains(this.pressed, x, y, origin);
    this.sink(this.pressed, inside);
  }

  up(id: number, x: number, y: number, origin: Vec3): void {
    const b = this.pressed;
    if (!b || id !== this.pressedId) return;
    this.pressed = null;
    this.pressedId = -1;
    this.sink(b, false);
    if (this.contains(b, x, y, origin)) {
      ButtonGroup.onClick?.();
      b.onTap();
    }
  }

  cancel(): void {
    if (this.pressed) this.sink(this.pressed, false);
    this.pressed = null;
    this.pressedId = -1;
  }

  /**
   * Presses the face down from wherever it rests (some buttons use a node that
   * sits elsewhere as their face: never move it to the origin).
   */
  private sink(b: UiButton, down: boolean): void {
    let rest = ButtonGroup.rest.get(b.face);
    // Not pressed yet: where it stands now is its rest (layout may have moved it).
    if (!rest || (down && !ButtonGroup.down.has(b.face))) {
      rest = b.face.position.clone();
      ButtonGroup.rest.set(b.face, rest);
    }
    if (down) ButtonGroup.down.add(b.face);
    else ButtonGroup.down.delete(b.face);
    b.face.setPosition(rest.x, rest.y - (down ? DEPTH * 0.6 : 0), rest.z);
  }
  private static readonly rest = new WeakMap<Node, Vec3>();
  private static readonly down = new WeakSet<Node>();

  private find(x: number, y: number, origin: Vec3): UiButton | null {
    for (let i = this.buttons.length - 1; i >= 0; i--) {
      const b = this.buttons[i];
      if (this.contains(b, x, y, origin)) return b;
    }
    return null;
  }

  private contains(b: UiButton, x: number, y: number, origin: Vec3): boolean {
    if (!b.enabled || !isShown(b.node)) return false;
    const p = b.node.getWorldPosition(this.tmp);
    const s = b.node.worldScale;
    const px = p.x - origin.x;
    const py = p.y - origin.y;
    return Math.abs(x - px) <= (b.w * s.x) / 2 + 10 && Math.abs(y - py) <= (b.h * s.y) / 2 + DEPTH + 10;
  }
}

/** A chunky 3D button with a label (and optional custom content inside the face). */
export function button(
  group: ButtonGroup,
  parent: Node,
  caption: string,
  w: number,
  h: number,
  style: ButtonStyle = Styles.blue,
  onTap: () => void = () => {},
  fontSize = Math.round(h * 0.42),
): UiButton {
  const node = makeNode('Button', parent, w, h);
  // Depth stays; the face (with border/gloss) moves down on press.
  const depth = makeGraphics('Depth', node);
  depth.fillColor = Theme.ink;
  depth.roundRect(-w / 2 - BORDER, -h / 2 - BORDER - DEPTH, w + BORDER * 2, h + BORDER * 2, RADIUS + BORDER);
  depth.fill();
  depth.fillColor = style.depth;
  depth.roundRect(-w / 2, -h / 2 - DEPTH, w, h, RADIUS);
  depth.fill();
  const face = makeNode('Face', node, w, h);
  chunkyBox(makeGraphics('Box', face), w, h, style.face, style.depth, RADIUS, 0);
  const l = text('Caption', face, caption, fontSize, style.text, style.text !== Theme.textDark);
  return group.add({ node, face, label: l, w, h, onTap, enabled: true });
}

/** Currency/stat chip: icon + value, e.g. coins in the top bar. */
/** Icon size on currency chips; it overhangs the chip's left end by half. */
export const CHIP_ICON = 64;

export function chip(parent: Node, iconName: IconName, w = 190, h = 52): { node: Node; value: Label } {
  const node = makeNode('Chip', parent, w, h);
  const g = makeGraphics('Bg', node);
  g.fillColor = Theme.ink;
  g.roundRect(-w / 2 - 3, -h / 2 - 3, w + 6, h + 6, h / 2 + 3);
  g.fill();
  g.fillColor = hex('#000000', 110);
  g.roundRect(-w / 2, -h / 2, w, h, h / 2);
  g.fill();
  // Icon sits centred on the chip's left end (genre look); the value fills the rest.
  const ic = icon(iconName, node, CHIP_ICON);
  ic.setPosition(-w / 2, 2);
  const value = text('Value', node, '0', Math.round(h * 0.5));
  value.node.setPosition(CHIP_ICON / 4, 0);
  return { node, value };
}

/** Horizontal progress bar; returns a setter for 0..1. */
export function progressBar(parent: Node, w: number, h: number, color: Color): { node: Node; set: (t: number) => void } {
  const node = makeNode('Bar', parent, w, h);
  const bg = makeGraphics('Bg', node);
  bg.fillColor = Theme.ink;
  bg.roundRect(-w / 2 - 3, -h / 2 - 3, w + 6, h + 6, h / 2 + 3);
  bg.fill();
  bg.fillColor = hex('#000000', 120);
  bg.roundRect(-w / 2, -h / 2, w, h, h / 2);
  bg.fill();
  // The fill is a unit-width shape scaled on x (no redraw).
  const fillNode = makeNode('Fill', node);
  fillNode.setPosition(-w / 2, 0);
  const f = makeGraphics('Shape', fillNode);
  f.fillColor = color;
  f.roundRect(0, -h / 2, w, h, h / 2);
  f.fill();
  const set = (t: number) => fillNode.setScale(Math.max(0.001, Math.min(1, t)), 1);
  set(0);
  return { node, set };
}

// ---------------------------------------------------------------- icons

export function iconCoin(g: Graphics, r = 18): void {
  g.fillColor = Theme.ink;
  g.circle(0, 0, r + 3);
  g.fill();
  g.fillColor = Theme.gold;
  g.circle(0, 0, r);
  g.fill();
  g.fillColor = hex('#FFE08A');
  g.circle(-r * 0.25, r * 0.25, r * 0.45);
  g.fill();
}

export function iconGem(g: Graphics, r = 18): void {
  const pts: [number, number][] = [
    [0, r],
    [r, r * 0.25],
    [0, -r],
    [-r, r * 0.25],
  ];
  g.fillColor = Theme.ink;
  g.moveTo(0, r + 4);
  g.lineTo(r + 4, r * 0.25);
  g.lineTo(0, -r - 4);
  g.lineTo(-r - 4, r * 0.25);
  g.close();
  g.fill();
  g.fillColor = Theme.gem;
  g.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) g.lineTo(pts[i][0], pts[i][1]);
  g.close();
  g.fill();
}

export function iconTrophy(g: Graphics, r = 18): void {
  g.fillColor = Theme.ink;
  g.roundRect(-r * 0.75 - 3, -r - 3, r * 1.5 + 6, r * 0.5 + 6, 4);
  g.fill();
  g.circle(0, r * 0.25, r * 0.8 + 3);
  g.fill();
  g.fillColor = Theme.trophy;
  g.roundRect(-r * 0.75, -r, r * 1.5, r * 0.5, 3);
  g.fill();
  g.rect(-r * 0.15, -r * 0.6, r * 0.3, r * 0.5);
  g.fill();
  g.circle(0, r * 0.25, r * 0.8);
  g.fill();
}
