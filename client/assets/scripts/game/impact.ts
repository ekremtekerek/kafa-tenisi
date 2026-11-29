import { Color, Node, Sprite } from 'cc';
import { disc, makeNode, ring, setShown } from './draw';

/**
 * Hit feel (render only): a bright flash ring and sparks where the ball was
 * struck. Pooled, allocation-free per hit.
 */
export type ImpactKind = 'kick' | 'head' | 'smash';

interface Spark {
  node: Node;
  sp: Sprite;
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  max: number;
  s0: number;
}

interface Flash {
  node: Node;
  sp: Sprite;
  life: number;
  max: number;
  r0: number;
  r1: number;
  c: Color;
}

const WHITE = new Color(255, 255, 255, 255);
const GOLD = new Color(255, 214, 90, 255);
const ORANGE = new Color(255, 140, 40, 255);
const TMP = new Color();

export class ImpactFx {
  readonly root: Node;
  private readonly sparks: Spark[] = [];
  private readonly flashes: Flash[] = [];
  private nextSpark = 0;
  private nextFlash = 0;
  private busy = false;

  constructor(parent: Node) {
    this.root = makeNode('Impact', parent);
    for (let i = 0; i < 48; i++) {
      const node = disc('S', this.root, 8, WHITE);
      setShown(node, false);
      this.sparks.push({ node, sp: node.getComponent(Sprite)!, x: 0, y: 0, vx: 0, vy: 0, life: 0, max: 1, s0: 1 });
    }
    for (let i = 0; i < 6; i++) {
      // Even slots: rings (the shock wave); odd slots: filled cores (the flash).
      const node = i % 2 ? disc('C', this.root, 30, WHITE) : ring('F', this.root, 32, WHITE);
      setShown(node, false);
      this.flashes.push({ node, sp: node.getComponent(Sprite)!, life: 0, max: 1, r0: 1, r1: 2, c: new Color() });
    }
  }

  /**
   * A hit at (x, y); dir = direction the ball leaves in (unit-ish), power 0..1
   * from the ball's new speed.
   */
  hit(x: number, y: number, dirX: number, dirY: number, kind: ImpactKind, power: number): void {
    const big = kind === 'smash';
    // Core flash first (bright, very short), then the shock ring.
    this.flash(x, y, big ? 0.12 : 0.09, 0.9, big ? 3 : 2.2, WHITE, true);
    this.flash(x, y, big ? 0.28 : 0.2, 0.8, big ? 4.2 : kind === 'head' ? 2.6 : 3.2, big ? ORANGE : GOLD, false);
    if (big) this.flash(x, y, 0.36, 0.6, 5.6, GOLD, false);
    const n = big ? 22 : kind === 'head' ? 10 : 14;
    for (let i = 0; i < n; i++) {
      // Sparks fly mostly against the ball's new direction (spray off the contact), some sideways.
      const spread = (Math.random() - 0.5) * 2.4;
      const ax = -dirX * Math.cos(spread) + dirY * Math.sin(spread) * 0.8;
      const ay = -dirY * Math.cos(spread) - dirX * Math.sin(spread) * 0.8;
      const sp = (big ? 760 : 520) * (0.5 + Math.random()) * (0.6 + 0.4 * power);
      const c = big ? (i % 3 === 0 ? WHITE : i % 3 === 1 ? GOLD : ORANGE) : i % 2 ? WHITE : GOLD;
      this.spark(x, y, ax * sp, ay * sp, 0.22 + Math.random() * 0.18, c, big ? 1.5 : 1.15);
    }
    this.busy = true;
  }

  private spark(x: number, y: number, vx: number, vy: number, life: number, c: Color, s0: number): void {
    const p = this.sparks[this.nextSpark];
    this.nextSpark = (this.nextSpark + 1) % this.sparks.length;
    p.x = x;
    p.y = y;
    p.vx = vx;
    p.vy = vy;
    p.life = life;
    p.max = life;
    p.s0 = s0;
    p.sp.color = c;
    setShown(p.node, true);
  }

  private flash(x: number, y: number, life: number, r0: number, r1: number, c: Color, core: boolean): void {
    // Cores live in odd slots, rings in even ones.
    let i = this.nextFlash;
    while ((i % 2 === 1) !== core) i = (i + 1) % this.flashes.length;
    const f = this.flashes[i];
    this.nextFlash = (i + 1) % this.flashes.length;
    f.life = life;
    f.max = life;
    f.r0 = r0;
    f.r1 = r1;
    f.c.set(c);
    f.sp.color = c;
    f.node.setPosition(x, y);
    f.node.setScale(r0, r0);
    setShown(f.node, true);
  }

  update(dt: number): void {
    if (!this.busy) return;
    let alive = 0;
    for (const p of this.sparks) {
      if (p.life <= 0) continue;
      p.life -= dt;
      if (p.life <= 0) {
        setShown(p.node, false);
        continue;
      }
      alive++;
      p.vy -= 900 * dt;
      p.vx *= 1 - 4 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      const k = p.life / p.max;
      p.node.setPosition(p.x, p.y);
      p.node.setScale(p.s0 * k, p.s0 * k);
    }
    for (const f of this.flashes) {
      if (f.life <= 0) continue;
      f.life -= dt;
      if (f.life <= 0) {
        setShown(f.node, false);
        continue;
      }
      alive++;
      const k = 1 - f.life / f.max;
      // Fast out, eased: most of the growth happens at once (reads as a punch).
      const e = 1 - (1 - k) * (1 - k);
      const r = f.r0 + (f.r1 - f.r0) * e;
      f.node.setScale(r, r);
      const c = f.c;
      TMP.set(c.r, c.g, c.b, Math.round(255 * (1 - k)));
      f.sp.color = TMP;
    }
    this.busy = alive > 0;
  }
}
