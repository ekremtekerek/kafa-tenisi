import { Color, Graphics, Node } from 'cc';
import { In } from '../sim/input';
import { disc, hex, makeGraphics, makeNode, ring } from './draw';

interface Button {
  readonly player: number;
  readonly bit: number;
  readonly node: Node;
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

const FACE = hex('#FFFFFF', 64);
const RING = hex('#FFFFFF', 150);
const ICON = hex('#FFFFFF', 235);
const ACCENT: Record<number, Color> = {
  [In.JUMP]: hex('#4CC9F0', 110),
  [In.KICK]: hex('#FF6B57', 120),
  [In.LOB]: hex('#FFD166', 110),
};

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
    disc('Face', node, r, ACCENT[bit] ?? FACE);
    ring('Ring', node, r, RING);
    drawIcon(makeGraphics('Icon', node), bit, r);
    this.buttons.push({ player, bit, node, x: 0, y: 0, r });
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
      b.node.active = b.player === 0 || twoPlayers;
      let x = 0;
      let y = 0;
      if (!twoPlayers) {
        switch (b.bit) {
          case In.LEFT: x = left + 100; y = bottom + 96; break;
          case In.RIGHT: x = left + 262; y = bottom + 96; break;
          case In.KICK: x = right - 100; y = bottom + 96; break;
          case In.LOB: x = right - 250; y = bottom + 80; break;
          case In.JUMP: x = right - 150; y = bottom + 250; break;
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
    this.root.active = v;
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
      const s = (this.bits[b.player] & b.bit) !== 0 ? 0.88 : 1;
      b.node.setScale(s, s);
    }
  }
}

/** Simple vector icons, drawn once. */
function drawIcon(g: Graphics, bit: number, r: number): void {
  const k = r / 70;
  g.lineWidth = 7 * k;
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
