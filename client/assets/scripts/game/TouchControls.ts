import { Color, Graphics, Node, Sprite } from 'cc';
import { In } from '../sim/input';
import { type IconName, hex, icon, makeGraphics, makeNode, setShown } from './draw';
import { CAPTURE } from './capture';
import { caption } from './ui/kit';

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
/** Shot / lob / jump: wide pills too (easy to hit with a thumb), a little shorter than the arrows. */
const ACT_HW = 108;
const ACT_HH = 66;
const ACT_GAP = 14;
const R_JUMP = ACT_HH;
const R_SHOT = ACT_HH;
const R_LOB = ACT_HH;
const R_POW = 54;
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
  [In.POWER1]: [hex('#2A2D35'), hex('#14161B')],
  [In.POWER2]: [hex('#2A2D35'), hex('#14161B')],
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
  /** Played with a keyboard (PC): the movement / shot buttons are hidden. */
  keyboard = false;
  private readonly bits = [0, 0];
  private readonly pow: { b: Button; ring: Graphics; art: Node; id: number; key: Node }[] = [];
  private meterShown = -1;
  private usedShown = -1;

  constructor(parent: Node) {
    this.root = makeNode('TouchControls', parent);
    for (let p = 0; p < 2; p++) {
      this.add(p, In.LEFT, R_MOVE);
      this.add(p, In.RIGHT, R_MOVE);
      this.add(p, In.JUMP, R_JUMP);
      this.add(p, In.KICK, R_SHOT);
      this.add(p, In.LOB, R_LOB);
    }
    // Super powers (one player only): painted icon + meter ring.
    for (const bit of [In.POWER1, In.POWER2]) {
      this.add(0, bit, R_POW);
      const b = this.buttons[this.buttons.length - 1];
      const ring = makeGraphics('Ring', b.node);
      ring.node.setSiblingIndex(0);
      const art = makeNode('Art', b.face);
      // PC: the key that fires it (Q / R), in a badge under the button.
      const key = makeNode('Key', b.node, 56, 40);
      key.setPosition(0, -R_POW - 26);
      const kb = makeGraphics('Bg', key);
      kb.fillColor = INK;
      kb.roundRect(-28, -20, 56, 40, 10);
      kb.fill();
      caption(key, bit === In.POWER1 ? 'Q' : 'R', 28, 50);
      setShown(key, false);
      this.pow.push({ b, ring, art, id: 0, key });
    }
  }

  private add(player: number, bit: number, r: number): void {
    const move = bit === In.LEFT || bit === In.RIGHT;
    const pill = bit !== In.POWER1 && bit !== In.POWER2;
    const hw = move ? MOVE_HW : pill ? ACT_HW : r;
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
      const isPow = b.bit === In.POWER1 || b.bit === In.POWER2;
      const powId = isPow ? this.pow.find((x) => x.b === b)?.id ?? 0 : 0;
      // Keyboard play (Google Play Games on PC): only the power buttons stay, for their meters (and mouse clicks).
      setShown(b.node, isPow ? !twoPlayers && powId !== 0 : !this.keyboard && (b.player === 0 || twoPlayers));
      const badge = isPow ? this.pow.find((x) => x.b === b)?.key : undefined;
      if (badge) setShown(badge, this.keyboard);
      let x = 0;
      let y = 0;
      if (!twoPlayers) {
        // One row at the arrows' height, both clusters the same distance from
        // their edge. Left thumb: two long move pills side by side. Right
        // thumb, left to right: smash/drive | lob | jump (wide pills).
        const y0 = bottom + 110;
        const padL = Math.max(40, visibleW * 0.07);
        const step = ACT_HW * 2 + ACT_GAP;
        // The right thumb sits closer to its edge than the left one (asked for in play-tests).
        const padR = Math.max(28, visibleW * 0.03);
        const jumpX = right - padR - ACT_HW;
        switch (b.bit) {
          case In.LEFT: x = left + padL + MOVE_HW; y = y0; break;
          case In.RIGHT: x = left + padL + MOVE_HW * 3 + 10; y = y0; break;
          case In.KICK: x = jumpX - step * 2; y = y0; break;
          case In.LOB: x = jumpX - step; y = y0; break;
          case In.JUMP: x = jumpX; y = y0; break;
          // Powers sit top-right, clear of the scoreboard and the thumbs.
          case In.POWER1: x = right - padL - R_POW - 150; y = visibleH / 2 - 190; break;
          case In.POWER2: x = right - padL - R_POW; y = visibleH / 2 - 190; break;
        }
      } else {
        const s = b.player === 0 ? 1 : -1;
        const edge = b.player === 0 ? left : right;
        switch (b.bit) {
          case In.LEFT: x = edge + s * (b.player === 0 ? 125 : 365); y = bottom + 86; break;
          case In.RIGHT: x = edge + s * (b.player === 0 ? 365 : 125); y = bottom + 86; break;
          case In.KICK: x = edge + s * (40 + ACT_HW); y = bottom + 250; break;
          case In.LOB: x = edge + s * (40 + ACT_HW * 3 + ACT_GAP); y = bottom + 250; break;
          case In.JUMP: x = edge + s * (40 + ACT_HW * 5 + ACT_GAP * 2); y = bottom + 250; break;
        }
      }
      b.x = x;
      b.y = y;
      b.node.setPosition(x, y);
    }
  }

  /** Shows the equipped powers (0 = empty slot, hidden). */
  setPowers(ids: readonly [number, number], visibleW: number, visibleH: number): void {
    ids.forEach((id, i) => {
      const p = this.pow[i];
      if (p.id === id) return;
      p.id = id;
      p.art.removeAllChildren();
      if (id) icon(('pw' + id) as IconName, p.art, R_POW * 2.1);
    });
    this.meterShown = -1;
    this.usedShown = -1;
    this.layout(visibleW, visibleH, this.twoPlayers);
  }

  /**
   * Meter 0..1 for player 0; buttons glow when full. Each power works once per
   * match: a used one turns grey and small. Redraws only on change.
   */
  setMeter(frac: number, used1 = false, used2 = false): void {
    const step = Math.round(Math.max(0, Math.min(1, frac)) * 60);
    const usedKey = (used1 ? 1 : 0) + (used2 ? 2 : 0);
    if (step === this.meterShown && usedKey === this.usedShown) return;
    this.meterShown = step;
    this.usedShown = usedKey;
    const ready = step >= 60;
    this.pow.forEach((p, i) => {
      const used = i === 0 ? used1 : used2;
      const g = p.ring;
      const r = p.b.r + 10;
      g.clear();
      if (!used) {
        g.lineWidth = 10;
        g.strokeColor = hex('#0B132B', 200);
        ringPath(g, r, 1);
        g.stroke();
        if (step > 0) {
          g.lineWidth = 8;
          g.strokeColor = ready ? hex('#FFD23F') : hex('#8BE428');
          ringPath(g, r, step / 60);
          g.stroke();
        }
      }
      for (const c of p.art.children) {
        const sp = c.getComponent(Sprite);
        if (sp) sp.color = used ? hex('#3E424B', 160) : ready ? hex('#FFFFFF') : hex('#8A8F99');
      }
      const k = used ? 0.8 : ready ? 1.12 : 1;
      p.b.face.setScale(k, k);
    });
  }

  setVisible(v: boolean): void {
    setShown(this.root, v && !CAPTURE);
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

  /** Where a player-1 button is (for the training match's pointer). */
  buttonBox(bit: number): { x: number; y: number; w: number; h: number } | null {
    const b = this.buttons.find((x) => x.player === 0 && x.bit === bit);
    return b ? { x: b.x, y: b.y, w: b.hw * 2, h: b.hh * 2 } : null;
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

/** Clockwise arc from 12 o'clock covering `t` of the circle (polyline). */
function ringPath(g: Graphics, r: number, t: number): void {
  const n = Math.max(2, Math.ceil(48 * t));
  for (let i = 0; i <= n; i++) {
    const a = Math.PI / 2 - (i / n) * t * Math.PI * 2;
    const x = Math.cos(a) * r;
    const y = Math.sin(a) * r;
    if (i === 0) g.moveTo(x, y);
    else g.lineTo(x, y);
  }
}
