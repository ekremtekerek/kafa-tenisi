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
  /** Half extents: a pill when hw > r (move buttons), a disc otherwise. */
  hw: number;
  hh: number;
}

const MAX_TOUCHES = 10;
/** Radii in design px; the action buttons are bigger, like in the genre's best games. */
/** Move buttons are long pills: the thumb slides between them with no dead gap. */
const MOVE_HW = 115;
const MOVE_HH = 70;
const R_MOVE = MOVE_HH;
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
    const pill = bit === In.LEFT || bit === In.RIGHT;
    const hw = pill ? MOVE_HW : r;
    const hh = r;
    const node = makeNode(`Btn${player}_${bit}`, this.root, hw * 2, hh * 2);
    const [face, depth] = COLORS[bit];
    const shape = (g: Graphics, dy: number, grow: number) => {
      if (pill) g.roundRect(-hw - grow, -hh - grow + dy, (hw + grow) * 2, (hh + grow) * 2, hh + grow);
      else g.circle(0, dy, r + grow);
    };
    const base = makeGraphics('Base', node);
    base.fillColor = INK;
    shape(base, -DEPTH, 5);
    base.fill();
    base.fillColor = depth;
    shape(base, -DEPTH, 0);
    base.fill();
    const faceNode = makeNode('Face', node);
    const f = makeGraphics('Disc', faceNode);
    f.fillColor = INK;
    shape(f, 0, 5);
    f.fill();
    f.fillColor = face;
    shape(f, 0, 0);
    f.fill();
    f.fillColor = hex('#FFFFFF', 70);
    f.ellipse(0, hh * 0.38, hw * 0.72, hh * 0.42);
    f.fill();
    drawIcon(makeGraphics('Icon', faceNode), bit, r);
    this.buttons.push({ player, bit, node, face: faceNode, x: 0, y: 0, r, hw, hh });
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
        // One row at the arrows' height. Left thumb: two long move pills
        // side by side. Right thumb, left to right: smash/drive | lob | jump.
        const y0 = bottom + 110;
        const gap = 172;
        const padL = Math.max(40, visibleW * 0.07);
        switch (b.bit) {
          case In.LEFT: x = left + padL + MOVE_HW; y = y0; break;
          case In.RIGHT: x = left + padL + MOVE_HW * 3 + 10; y = y0; break;
          case In.KICK: x = right - inset - gap * 2; y = y0; break;
          case In.LOB: x = right - inset - gap; y = y0; break;
          case In.JUMP: x = right - inset; y = y0; break;
        }
      } else {
        const s = b.player === 0 ? 1 : -1;
        const edge = b.player === 0 ? left : right;
        switch (b.bit) {
          case In.LEFT: x = edge + s * (b.player === 0 ? 125 : 365); y = bottom + 86; break;
          case In.RIGHT: x = edge + s * (b.player === 0 ? 365 : 125); y = bottom + 86; break;
          case In.KICK: x = edge + s * 86; y = bottom + 250; break;
          case In.LOB: x = edge + s * 230; y = bottom + 250; break;
          case In.JUMP: x = edge + s * 370; y = bottom + 250; break;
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

  /**
   * Nearest button whose enlarged shape contains the point. Distance is
   * measured to the shape (not its centre), so neighbouring pills split the
   * gap between them evenly: no dead zone.
   */
  private hit(x: number, y: number): number {
    let best = -1;
    let bestD = Infinity;
    for (let i = 0; i < this.buttons.length; i++) {
      const b = this.buttons[i];
      if (b.player === 1 && !this.twoPlayers) continue;
      // Distance from the point to the button's core segment (pill axis).
      const core = b.hw - b.hh;
      const dx = Math.max(0, Math.abs(x - b.x) - core);
      const dy = y - b.y;
      const d = Math.sqrt(dx * dx + dy * dy) - b.hh;
      const slop = b.hh * (HIT_SCALE - 1) + (core > 0 ? 24 : 0);
      if (d < slop && d < bestD) {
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

/**
 * Bold vector icons, drawn once: each shape is stroked twice (thick dark
 * outline, then white) so it reads at a glance on any button colour.
 */
function drawIcon(g: Graphics, bit: number, r: number): void {
  const k = r / 70;
  const INK_C = hex('#0B132B');
  /** Draws `path` as a filled white shape with a dark outline. */
  const solid = (path: () => void) => {
    g.lineWidth = 9 * k;
    g.strokeColor = INK_C;
    path();
    g.stroke();
    g.fillColor = ICON;
    path();
    g.fill();
  };
  /** Draws `path` as a thick white line with a dark outline. */
  const line = (path: () => void, w: number) => {
    g.lineWidth = (w + 8) * k;
    g.strokeColor = INK_C;
    path();
    g.stroke();
    g.lineWidth = w * k;
    g.strokeColor = ICON;
    path();
    g.stroke();
  };
  const ball = (x: number, y: number, rr: number) => {
    g.fillColor = INK_C;
    g.circle(x * k, y * k, (rr + 4) * k);
    g.fill();
    g.fillColor = hex('#D8F04A');
    g.circle(x * k, y * k, rr * k);
    g.fill();
  };
  switch (bit) {
    case In.LEFT:
    case In.RIGHT: {
      const d = bit === In.LEFT ? -1 : 1;
      solid(() => {
        g.moveTo(d * 30 * k, 0);
        g.lineTo(-d * 20 * k, 32 * k);
        g.lineTo(-d * 20 * k, -32 * k);
        g.close();
      });
      break;
    }
    case In.JUMP:
      // Big up arrow.
      solid(() => {
        g.moveTo(0, 36 * k);
        g.lineTo(30 * k, 4 * k);
        g.lineTo(12 * k, 4 * k);
        g.lineTo(12 * k, -32 * k);
        g.lineTo(-12 * k, -32 * k);
        g.lineTo(-12 * k, 4 * k);
        g.lineTo(-30 * k, 4 * k);
        g.close();
      });
      break;
    case In.KICK:
      // From above: ball high, arrow driving down and forward (drive / smash).
      ball(-16, 20, 13);
      line(() => {
        g.moveTo(-8 * k, 8 * k);
        g.lineTo(18 * k, -16 * k);
      }, 9);
      solid(() => {
        g.moveTo(30 * k, -28 * k);
        g.lineTo(4 * k, -24 * k);
        g.lineTo(24 * k, -4 * k);
        g.close();
      });
      break;
    case In.LOB:
      // From below: ball low, arrow arcing up and over.
      ball(-20, -22, 13);
      line(() => {
        g.arc(4 * k, -10 * k, 24 * k, Math.PI * 1.05, Math.PI * 0.12, false);
      }, 9);
      solid(() => {
        g.moveTo(34 * k, -16 * k);
        g.lineTo(18 * k, 2 * k);
        g.lineTo(38 * k, 8 * k);
        g.close();
      });
      break;
  }
}
