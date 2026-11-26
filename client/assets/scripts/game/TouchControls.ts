import { Node } from 'cc';
import { In } from '../sim/input';
import { circle, hex, label, makeNode } from './draw';

interface Button {
  readonly player: number;
  readonly bit: number;
  readonly node: Node;
  x: number;
  y: number;
  r: number;
}

const MAX_TOUCHES = 10;
const BTN_R = 64;
/** Touch slop: fingers are bigger than the drawn button. */
const HIT_SCALE = 1.35;

/**
 * Multi-touch virtual pad. Fingers may slide between buttons (left -> right)
 * without lifting. Allocation-free per event.
 */
export class TouchControls {
  readonly root: Node;
  private readonly buttons: Button[] = [];
  /** touch id -> button index, -1 when free. Touch ids are small integers. */
  private readonly touchIds = new Int32Array(MAX_TOUCHES).fill(-1);
  private readonly touchBtn = new Int32Array(MAX_TOUCHES).fill(-1);
  private twoPlayers = false;
  private readonly bits = [0, 0];

  constructor(parent: Node) {
    this.root = makeNode('TouchControls', parent);
    for (let p = 0; p < 2; p++) {
      this.add(p, In.LEFT, '◀');
      this.add(p, In.RIGHT, '▶');
      this.add(p, In.JUMP, '▲');
      this.add(p, In.KICK, '●');
    }
  }

  private add(player: number, bit: number, glyph: string): void {
    const node = makeNode(`Btn${player}_${bit}`, this.root, BTN_R * 2, BTN_R * 2);
    circle('Bg', node, BTN_R, hex('#FFFFFF', 70), hex('#FFFFFF', 160), 3);
    label('Glyph', node, glyph, { size: 46, color: hex('#FFFFFF', 230) });
    this.buttons.push({ player, bit, node, x: 0, y: 0, r: BTN_R });
  }

  /** Single player: move on the left thumb, jump/kick on the right. Two players: one cluster per side. */
  layout(visibleW: number, visibleH: number, twoPlayers: boolean): void {
    this.twoPlayers = twoPlayers;
    const left = -visibleW / 2;
    const right = visibleW / 2;
    const bottom = -visibleH / 2;
    const m = BTN_R + 22;
    const gap = BTN_R * 2 + 26;
    for (const b of this.buttons) {
      b.node.active = b.player === 0 || twoPlayers;
      let x = 0;
      let y = bottom + m;
      if (!twoPlayers) {
        if (b.bit === In.LEFT) x = left + m;
        else if (b.bit === In.RIGHT) x = left + m + gap;
        else if (b.bit === In.KICK) x = right - m;
        else {
          x = right - m - gap * 0.85;
          y = bottom + m + gap * 0.55;
        }
      } else {
        // Cluster: [◀][▶] bottom row, [▲][●] top row, mirrored for player 1.
        const s = b.player === 0 ? 1 : -1;
        const edge = b.player === 0 ? left + m : right - m;
        const col = b.bit === In.LEFT || b.bit === In.JUMP ? 0 : 1;
        const row = b.bit === In.JUMP || b.bit === In.KICK ? 1 : 0;
        const c = b.player === 0 ? col : 1 - col;
        x = edge + s * c * gap;
        y = bottom + m + row * gap * 0.92;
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
    for (let i = 0; i < this.buttons.length; i++) {
      const b = this.buttons[i];
      const pressed = (this.bits[b.player] & b.bit) !== 0;
      const s = pressed ? 0.9 : 1;
      b.node.setScale(s, s);
    }
  }
}
