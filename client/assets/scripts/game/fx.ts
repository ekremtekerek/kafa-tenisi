import { Node } from 'cc';
import { disc, hex, makeNode, setShown } from './draw';

const COLORS = ['#FFD166', '#FF6B57', '#2EC4B6', '#4CC9F0', '#B388FF', '#FFFFFF'].map((c) => hex(c));
const N = 36;

interface Piece {
  node: Node;
  x: number;
  y: number;
  vx: number;
  vy: number;
  spin: number;
  angle: number;
  life: number;
}

/**
 * Pooled confetti burst (sprites; no allocation while playing). Render-only:
 * never touches the simulation.
 */
export class Confetti {
  readonly root: Node;
  private readonly pieces: Piece[] = [];
  private active = 0;

  constructor(parent: Node) {
    this.root = makeNode('Confetti', parent);
    for (let i = 0; i < N; i++) {
      const node = disc('Bit', this.root, 7, COLORS[i % COLORS.length]);
      node.setScale(1, 0.55);
      setShown(node, false);
      this.pieces.push({ node, x: 0, y: 0, vx: 0, vy: 0, spin: 0, angle: 0, life: 0 });
    }
  }

  /** Bursts from (x, y) in canvas coordinates. */
  burst(x: number, y: number): void {
    for (const p of this.pieces) {
      p.x = x;
      p.y = y;
      const a = Math.random() * Math.PI;
      const s = 380 + Math.random() * 520;
      p.vx = Math.cos(a) * s;
      p.vy = Math.sin(a) * s;
      p.spin = (Math.random() * 2 - 1) * 900;
      p.angle = Math.random() * 360;
      p.life = 1.2 + Math.random() * 0.6;
      setShown(p.node, true);
    }
    this.active = N;
  }

  update(dt: number): void {
    if (this.active === 0) return;
    let alive = 0;
    for (const p of this.pieces) {
      if (p.life <= 0) continue;
      p.life -= dt;
      if (p.life <= 0) {
        setShown(p.node, false);
        continue;
      }
      alive++;
      p.vy -= 1400 * dt;
      p.vx *= 1 - 1.2 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.angle += p.spin * dt;
      p.node.setPosition(p.x, p.y);
      p.node.angle = p.angle;
    }
    this.active = alive;
  }
}
