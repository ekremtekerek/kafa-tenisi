import { Color, Node, Sprite } from 'cc';
import { disc, hex, makeNode, setShown } from './draw';
import { KIT_COLORS } from '../meta/accessories';

/**
 * Accessory effects (render-only, pooled, no allocation while playing):
 * ball trail, shoe effect while running, point celebration. Variant n = 1..6.
 */
const PALETTE: Record<'trail' | 'shoefx' | 'celebrate', string[][]> = {
  trail: [['#FFFFFF'], ['#FFD23F', '#FF8C1A', '#FF4D2E'], ['#BFF3FF', '#5BE3FF', '#2F9BFF'], ['#FF5A5F', '#FFC21A', '#8BE428', '#2F9BFF', '#B04CFF'], ['#E3B8FF', '#B04CFF', '#7B3FD1'], ['#FFF1A8', '#FFD23F', '#E0A800']],
  shoefx: [['#D9C7A3', '#BFAE8A'], ['#FFF1A8', '#FFD23F'], ['#FFB347', '#FF6B2E', '#FF3B1F'], ['#FF7AB6', '#FF4D8D'], ['#FFF1A8', '#FFD23F', '#FFFFFF'], ['#BFF3FF', '#5BE3FF', '#FFFFFF']],
  celebrate: [['#FFD166', '#FF6B57', '#2EC4B6', '#4CC9F0', '#B388FF'], ['#FFFFFF', '#FFD23F', '#FF5A5F', '#5BE3FF'], ['#FFD23F', '#E0A800', '#FFF1A8'], ['#FF7AB6', '#FF4D8D', '#FFC2DE'], ['#FFF1A8', '#FFD23F', '#FFFFFF'], ['#BFF3FF', '#5BE3FF', '#FFFFFF', '#7B9BFF']],
};

function colors(kind: keyof typeof PALETTE, n: number): Color[] {
  return (PALETTE[kind][Math.max(0, Math.min(5, n - 1))] ?? ['#FFFFFF']).map((c) => hex(c));
}

/** Kit colour for variant n (null = original). */
export function kitColor(n: number): Color | null {
  return n >= 1 && n <= KIT_COLORS.length ? hex(KIT_COLORS[n - 1]) : null;
}

/** Swatch colours for UI previews. */
export function gearColors(kind: keyof typeof PALETTE, n: number): Color[] {
  return colors(kind, n);
}

interface P {
  node: Node;
  sp: Sprite;
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  max: number;
  g: number;
  s0: number;
}

class Pool {
  readonly root: Node;
  private readonly ps: P[] = [];
  private next = 0;
  private active = 0;

  constructor(parent: Node, name: string, size: number, r: number) {
    this.root = makeNode(name, parent);
    for (let i = 0; i < size; i++) {
      const node = disc('P', this.root, r, Color.WHITE);
      setShown(node, false);
      this.ps.push({ node, sp: node.getComponent(Sprite)!, x: 0, y: 0, vx: 0, vy: 0, life: 0, max: 1, g: 0, s0: 1 });
    }
  }

  spawn(x: number, y: number, vx: number, vy: number, life: number, c: Color, g: number, scale: number): void {
    const p = this.ps[this.next];
    this.next = (this.next + 1) % this.ps.length;
    p.x = x;
    p.y = y;
    p.vx = vx;
    p.vy = vy;
    p.life = life;
    p.max = life;
    p.g = g;
    p.s0 = scale;
    p.sp.color = c;
    setShown(p.node, true);
    this.active = this.ps.length;
  }

  update(dt: number): void {
    if (!this.active) return;
    let alive = 0;
    for (const p of this.ps) {
      if (p.life <= 0) continue;
      p.life -= dt;
      if (p.life <= 0) {
        setShown(p.node, false);
        continue;
      }
      alive++;
      p.vy -= p.g * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      const k = p.life / p.max;
      p.node.setPosition(p.x, p.y);
      p.node.setScale(p.s0 * (0.4 + 0.6 * k), p.s0 * (0.4 + 0.6 * k));
    }
    this.active = alive;
  }
}

const TMP = new Color();
/** Speed streak of a fast ball when the hitter wears no trail. */
const PLAIN = [new Color(255, 255, 255, 255)];
/** Trail style of a flying fire shot (beats the hitter's own trail). */
const FIRE_STYLE = -2;
const FLAME = [new Color(255, 230, 90, 255), new Color(255, 140, 30, 255), new Color(240, 60, 20, 255), new Color(255, 190, 50, 255)];

/** Ball trail: a fading chain of dots behind the ball, coloured by the last hitter's trail. */
export class BallTrail {
  readonly root: Node;
  private readonly dots: { node: Node; sp: Sprite }[] = [];
  private readonly xs = new Float32Array(14);
  private readonly ys = new Float32Array(14);
  private head = 0;
  private filled = 0;
  private style = 0;
  private tick = 0;

  constructor(parent: Node) {
    const root = makeNode('Trail', parent);
    this.root = root;
    for (let i = 0; i < this.xs.length; i++) {
      const node = disc('T', root, 16, Color.WHITE);
      setShown(node, false);
      this.dots.push({ node, sp: node.getComponent(Sprite)! });
    }
  }

  /**
   * n = trail variant of whoever hit last (0 = none: a faint streak only while the ball is fast).
   * `fire` = a fire shot is flying: a big flickering flame tail beats any trail.
   */
  update(x: number, y: number, nIn: number, fast = false, fire = false): void {
    const n = fire ? FIRE_STYLE : nIn || (fast ? -1 : 0);
    if (n !== this.style) {
      this.style = n;
      this.filled = 0;
    }
    if (!n) {
      for (const d of this.dots) setShown(d.node, false);
      return;
    }
    this.xs[this.head] = x;
    this.ys[this.head] = y;
    this.head = (this.head + 1) % this.xs.length;
    this.filled = Math.min(this.xs.length, this.filled + 1);
    this.tick++;
    const flame = n === FIRE_STYLE;
    const cs = flame ? FLAME : n < 0 ? PLAIN : colors('trail', n);
    for (let i = 0; i < this.dots.length; i++) {
      const d = this.dots[i];
      if (i >= this.filled) {
        setShown(d.node, false);
        continue;
      }
      const idx = (this.head - 1 - i + this.xs.length * 2) % this.xs.length;
      const k = 1 - i / this.xs.length;
      setShown(d.node, true);
      d.node.setPosition(this.xs[idx], this.ys[idx]);
      // The flame is wide at the ball and flickers.
      const sc = flame ? k * (2.2 + 0.35 * (((this.tick + i) * 7) % 3)) : k;
      d.node.setScale(sc, sc);
      const c = cs[(i + (n === 4 || flame ? this.tick >> 1 : 0)) % cs.length];
      TMP.set(c.r, c.g, c.b, Math.round((flame ? 235 : n < 0 ? 90 : 200) * k));
      d.sp.color = TMP;
    }
  }
}

/** Shoe effect + celebration particles for both players. */
export class GearFx {
  private readonly shoe: Pool;
  private readonly party: Pool;
  private readonly acc = [0, 0, 0, 0];

  constructor(parent: Node) {
    this.shoe = new Pool(parent, 'ShoeFx', 48, 9);
    this.party = new Pool(parent, 'Celebrate', 64, 11);
  }

  /** Call every frame for a running, grounded player (x, y at the feet). */
  run(p: number, x: number, y: number, dir: number, n: number, dt: number): void {
    if (!n) return;
    this.acc[p] += dt;
    if (this.acc[p] < 0.045) return;
    this.acc[p] = 0;
    const cs = colors('shoefx', n);
    const c = cs[Math.floor(Math.random() * cs.length)];
    const rise = n === 3 ? 160 : n === 4 || n === 5 ? 120 : 60;
    this.shoe.spawn(x - dir * 18, y + 6, -dir * (40 + Math.random() * 60), rise + Math.random() * 60, 0.45, c, n === 1 ? 120 : -40, n === 1 ? 1.2 : 0.9);
  }

  /** Point won: a burst in the winner's style. */
  celebrate(x: number, y: number, n: number): void {
    const cs = colors('celebrate', Math.max(1, n));
    const count = 40;
    for (let i = 0; i < count; i++) {
      const a = n === 2 ? (i / count) * Math.PI * 2 : Math.PI * (0.1 + 0.8 * Math.random());
      const sp = n === 2 ? 420 : n === 6 ? 700 : 300 + Math.random() * 400;
      const g = n === 3 ? 900 : n === 4 ? -60 : 700;
      this.party.spawn(x, y, Math.cos(a) * sp, Math.sin(a) * sp, 0.9 + Math.random() * 0.5, cs[i % cs.length], g, n === 5 ? 1.3 : 1);
    }
  }

  update(dt: number): void {
    this.shoe.update(dt);
    this.party.update(dt);
  }
}
