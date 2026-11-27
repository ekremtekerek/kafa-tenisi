import { Color, Node, Rect, Sprite, SpriteFrame, Texture2D, UITransform, resources } from 'cc';
import { makeNode } from './draw';

/**
 * Animated stadium crowd over the painted empty stands. All fans come from
 * ONE atlas texture (resources/crowd/fans.png, 6 fans x {idle, cheer}), so
 * the whole crowd is a single draw call. Render-only.
 */

const CELL = 128;
const KINDS = 6;
let frames: SpriteFrame[] = [];

export function loadCrowd(): Promise<void> {
  return new Promise((resolve) => {
    resources.load('crowd/fans/texture', Texture2D, (err, tex) => {
      if (!err && tex) {
        frames = [];
        for (let row = 0; row < 2; row++) {
          for (let k = 0; k < KINDS; k++) {
            const sf = new SpriteFrame();
            sf.texture = tex;
            sf.rect = new Rect(k * CELL, row * CELL, CELL, CELL);
            frames.push(sf);
          }
        }
      }
      resolve();
    });
  });
}

interface Fan {
  node: Node;
  sprite: Sprite;
  kind: number;
  baseY: number;
  phase: number;
  speed: number;
}

/** Seat rows (world y, fan size, tint) and aisles (world x ranges) of the arena art. */
export interface CrowdLayout {
  rows: { y: number; size: number; shade: number }[];
  xFrom: number;
  xTo: number;
  step: number;
  aisles: [number, number][];
  /** Share of seats taken, 0..1 (bigger stadiums fill up more). */
  fill?: number;
}

export class Crowd {
  readonly root: Node;
  private readonly fans: Fan[] = [];
  private time = 0;
  private cheer = 0;
  private cheering = false;

  constructor(parent: Node, layout: CrowdLayout) {
    this.root = makeNode('Crowd', parent);
    if (frames.length === 0) return;
    // Deterministic layout so every device shows the same crowd.
    let seed = 1337;
    const rand = () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    // Back rows first so the front rows overlap them.
    for (const row of layout.rows) {
      const c = new Color(row.shade, row.shade, Math.min(255, row.shade + 18), 255);
      for (let x = layout.xFrom; x <= layout.xTo; x += layout.step) {
        if (layout.aisles.some(([a, b]) => x > a && x < b)) continue;
        if (rand() > (layout.fill ?? 0.88)) continue; // empty seats
        const kind = Math.floor(rand() * KINDS);
        const node = makeNode('Fan', this.root, row.size, row.size);
        const sp = node.addComponent(Sprite);
        sp.sizeMode = Sprite.SizeMode.CUSTOM;
        sp.spriteFrame = frames[kind];
        sp.color = c;
        node.getComponent(UITransform)!.setAnchorPoint(0.5, 0);
        node.getComponent(UITransform)!.setContentSize(row.size, row.size);
        const fx = x + (rand() - 0.5) * layout.step * 0.4;
        node.setPosition(fx, row.y);
        if (rand() < 0.5) node.setScale(-1, 1); // variety: mirror half of them
        this.fans.push({ node, sprite: sp, kind, baseY: row.y, phase: rand() * Math.PI * 2, speed: 2 + rand() * 2.5 });
      }
    }
  }

  /** Everyone jumps up and cheers for a while (a point was scored). */
  celebrate(seconds = 2.6): void {
    this.cheer = seconds;
    if (!this.cheering) {
      this.cheering = true;
      for (const f of this.fans) f.sprite.spriteFrame = frames[KINDS + f.kind];
    }
  }

  update(dt: number): void {
    if (this.fans.length === 0) return;
    this.time += dt;
    if (this.cheer > 0) {
      this.cheer -= dt;
      if (this.cheer <= 0 && this.cheering) {
        this.cheering = false;
        for (const f of this.fans) f.sprite.spriteFrame = frames[f.kind];
      }
    }
    const amp = this.cheering ? 9 : 1.6;
    const speedMul = this.cheering ? 3.2 : 1;
    const t = this.time;
    for (const f of this.fans) {
      const bob = Math.abs(Math.sin(t * f.speed * speedMul + f.phase)) * amp;
      f.node.setPosition(f.node.position.x, f.baseY + bob);
    }
  }
}
