import { Color, Graphics, Node } from 'cc';
import { In } from '../sim/input';
import { hex, makeGraphics, makeNode, setShown } from './draw';

interface Button {
  readonly player: number;
  readonly bit: number;
  readonly node: Node;
  readonly face: Node;
  x: number;
  y: number;
  r: number;
}

const MAX_TOUCHES = 10;
/** Radii in design px; the action buttons are bigger, like in the genre's best games. */
const R_MOVE = 70;
const R_JUMP = 78;
const R_SHOT = 70;
const R_LOB = 58;
/** Touch slop: fingers are bigger than the drawn button. */
const HIT_SCALE = 1.3;

const INK = hex('#0B132B');
const ICON = hex('#FFFFFF');
/** Opaque glossy buttons (face, depth): readable over any background, no alpha tricks. */
const COLORS: Record<number, [Color, Color]> = {
  [In.LEFT]: [hex('#3A86FF'), hex('#2253B8')],
  [In.RIGHT]: [hex('#3A86FF'), hex('#2253B8')],
  [In.JUMP]: [hex('#2EC4B6'), hex('#1B8077')],
  [In.KICK]: [hex('#FF6B57'), hex('#B8323A')],
  [In.LOB]: [hex('#FFB703'), hex('#B87F00')],
};
const DEPTH = 7;

/**
 * Multi-touch virtual pad with drawn icons (language-independent).
 * Fingers may slide between buttons without lifting. Allocation-free per event.
 */
export class TouchControls {
  readonly root: Node;
  private readonly buttons: Button[] = [];
  /** touch id -> slot; slot -> button index (-1 when free). */
  private readonly touchIds = new Int32Array(MAX_TOUCHES).fill(-1);
  private readonly touchBtn = new Int32Array(MAX_TOUCHES).fill(-1);
  private twoPlayers = false;
  private readonly bits = [0, 0];

  constructor(parent: Node) {
    this.root = makeNode('TouchControls', parent);
    for (let p = 0; p < 2; p++) {
      this.add(p, In.LEFT, R_MOVE);
      this.add(p, In.RIGHT, R_MOVE);
      this.add(p, In.JUMP, R_JUMP);
      this.add(p, In.KICK, R_SHOT);
      this.add(p, In.LOB, R_LOB);
    }
  }

  private add(player: number, bit: number, r: number): void {
    const node = makeNode(`Btn${player}_${bit}`, this.root, r * 2, r * 2);
    const [face, depth] = COLORS[bit];
    const base = makeGraphics('Base', node);
    base.fillColor = INK;
    base.circle(0, -DEPTH, r + 5);
    base.fill();
    base.fillColor = depth;
    base.circle(0, -DEPTH, r);
    base.fill();
    const faceNode = makeNode('Face', node);
    const f = makeGraphics('Disc', faceNode);
    f.fillColor = INK;
    f.circle(0, 0, r + 5);
    f.fill();
    f.fillColor = face;
    f.circle(0, 0, r);
    f.fill();
    f.fillColor = hex('#FFFFFF', 70);
    f.ellipse(0, r * 0.38, r * 0.72, r * 0.42);
    f.fill();
    drawIcon(makeGraphics('Icon', faceNode), bit, r);
    this.buttons.push({ player, bit, node, face: faceNode, x: 0, y: 0, r });
  }

  /**
   * One player: move on the left thumb; jump / shot / lob fanned around the
   * right thumb. Two players on one phone: a compact cluster per side.
   */
  layout(visibleW: number, visibleH: number, twoPlayers: boolean): void {
    this.twoPlayers = twoPlayers;
    const left = -visibleW / 2;
    const right = visibleW / 2;
    const bottom = -visibleH / 2;
    for (const b of this.buttons) {
      setShown(b.node, b.player === 0 || twoPlayers);
      let x = 0;
      let y = 0;
      if (!twoPlayers) {
        // Thumbs rest well inside the edges (curved screens, phone cases):
        // the clusters start ~15% of the width in, never closer than 230 px.
        const inset = Math.max(230, visibleW * 0.15);
        switch (b.bit) {
          case In.LEFT: x = left + inset; y = bottom + 110; break;
          case In.RIGHT: x = left + inset + 175; y = bottom + 110; break;
          case In.KICK: x = right - inset; y = bottom + 110; break;
          case In.LOB: x = right - inset - 165; y = bottom + 92; break;
          case In.JUMP: x = right - inset - 70; y = bottom + 268; break;
        }
      } else {
        const s = b.player === 0 ? 1 : -1;
        const edge = b.player === 0 ? left : right;
        switch (b.bit) {
          case In.LEFT: x = edge + s * (b.player === 0 ? 86 : 230); y = bottom + 86; break;
          case In.RIGHT: x = edge + s * (b.player === 0 ? 230 : 86); y = bottom + 86; break;
          case In.JUMP: x = edge + s * 86; y = bottom + 236; break;
          case In.KICK: x = edge + s * 230; y = bottom + 236; break;
          case In.LOB: x = edge + s * 360; y = bottom + 160; break;
        }
      }
      b.x = x;
      b.y = y;
      b.node.setPosition(x, y);
    }
  }

  setVisible(v: boolean): void {
    setShown(this.root, v);
  }

  /** x, y are in canvas-centered UI coordinates. */
  onTouchStart(id: number, x: number, y: number): void {
    const slot = this.slotFor(id, true);
    if (slot >= 0) this.touchBtn[slot] = this.hit(x, y);
    this.recompute();
  }

  onTouchMove(id: number, x: number, y: number): void {
    const slot = this.slotFor(id, false);
    if (slot < 0) return;
    const b = this.hit(x, y);
    if (b !== this.touchBtn[slot]) {
      this.touchBtn[slot] = b;
      this.recompute();
    }
  }

  onTouchEnd(id: number): void {
    const slot = this.slotFor(id, false);
    if (slot < 0) return;
    this.touchIds[slot] = -1;
    this.touchBtn[slot] = -1;
    this.recompute();
  }

  reset(): void {
    this.touchIds.fill(-1);
    this.touchBtn.fill(-1);
    this.recompute();
  }

  input(player: number): number {
    return this.bits[player];
  }

  private slotFor(id: number, create: boolean): number {
    for (let i = 0; i < MAX_TOUCHES; i++) if (this.touchIds[i] === id) return i;
    if (!create) return -1;
    for (let i = 0; i < MAX_TOUCHES; i++) {
      if (this.touchIds[i] === -1) {
        this.touchIds[i] = id;
        return i;
      }
    }
    return -1;
  }

  /** Nearest button whose (enlarged) circle contains the point. */
  private hit(x: number, y: number): number {
    let best = -1;
    let bestD = Infinity;
    for (let i = 0; i < this.buttons.length; i++) {
      const b = this.buttons[i];
      if (b.player === 1 && !this.twoPlayers) continue;
      const dx = x - b.x;
      const dy = y - b.y;
      const d = dx * dx + dy * dy;
      const rr = b.r * HIT_SCALE;
      if (d < rr * rr && d < bestD) {
        bestD = d;
        best = i;
      }
    }
    return best;
  }

  private recompute(): void {
    this.bits[0] = 0;
    this.bits[1] = 0;
    for (let i = 0; i < MAX_TOUCHES; i++) {
      const bi = this.touchBtn[i];
      if (bi >= 0) {
        const b = this.buttons[bi];
        this.bits[b.player] |= b.bit;
      }
    }
    for (const b of this.buttons) {
      // Pressed: the face sinks into its depth, like a physical button.
      b.face.setPosition(0, (this.bits[b.player] & b.bit) !== 0 ? -DEPTH + 1 : 0);
    }
  }
}

/** Simple vector icons, drawn once. */
function drawIcon(g: Graphics, bit: number, r: number): void {
  const k = r / 70;
  g.lineWidth = 8 * k;
  g.strokeColor = ICON;
  g.fillColor = ICON;
  switch (bit) {
    case In.LEFT:
    case In.RIGHT: {
      const d = bit === In.LEFT ? -1 : 1;
      g.moveTo(d * 22 * k, 0);
      g.lineTo(-d * 14 * k, 24 * k);
      g.lineTo(-d * 14 * k, -24 * k);
      g.close();
      g.fill();
      break;
    }
    case In.JUMP:
      // Double chevron up.
      for (const oy of [-14, 8]) {
        g.moveTo(-22 * k, oy * k);
        g.lineTo(0, (oy + 20) * k);
        g.lineTo(22 * k, oy * k);
        g.stroke();
      }
      break;
    case In.KICK:
      // Ball with speed lines: a hard, flat shot.
      g.circle(12 * k, 0, 15 * k);
      g.fill();
      for (const oy of [-10, 0, 10]) {
        g.moveTo(-30 * k, oy * k);
        g.lineTo(-10 * k, oy * k);
      }
      g.lineWidth = 5 * k;
      g.stroke();
      break;
    case In.LOB:
      // High arc ending in a ball: lob / drop.
      g.lineWidth = 5 * k;
      g.arc(0, -14 * k, 22 * k, Math.PI * 0.95, Math.PI * 0.05, false);
      g.stroke();
      g.circle(21 * k, -16 * k, 9 * k);
      g.fill();
      break;
  }
}
