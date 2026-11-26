import { Graphics, Label, Node } from 'cc';
import {
  BALL_R,
  BODY_OY,
  BODY_R,
  CEIL_Y,
  FIELD_W,
  FOOT_KICK_R,
  FOOT_REST_OX,
  FOOT_REST_OY,
  FOOT_REST_R,
  FP,
  HEAD_OY,
  HEAD_R,
  NET_H,
  NET_HALF,
  NET_X,
} from '../sim/constants';
import { kickFrame, swingFootX, swingFootY } from '../sim/match';
import { B_X, B_Y, P_X, P_Y, S_BALL, facing, playerBase } from '../sim/state';
import { circle, hex, label, makeGraphics, makeNode } from './draw';

/** World px below the ground line that are still drawn (grass/dirt). */
export const GROUND_PAD = 70;
/** Visible world box in px: x [0, FIELD_W], y [-GROUND_PAD, WORLD_TOP]. */
export const WORLD_W = FIELD_W / FP;
export const WORLD_TOP = 545;
export const WORLD_H = WORLD_TOP + GROUND_PAD;

const C = {
  skyTop: hex('#5BC0EB'),
  grass: hex('#7BC950'),
  grassDark: hex('#5FA83A'),
  line: hex('#FFFFFF', 220),
  netPost: hex('#33415C'),
  netMesh: hex('#FFFFFF', 150),
  shadow: hex('#000000', 60),
  ball: hex('#D8F04A'),
  ballSeam: hex('#FFFFFF'),
  skinA: hex('#F5C6A5'),
  skinB: hex('#9C6B4E'),
  shirtA: hex('#FF6B57'),
  shirtB: hex('#2EC4B6'),
  shoe: hex('#22223B'),
  eye: hex('#FFFFFF'),
  pupil: hex('#1B1B1E'),
  outline: hex('#1B1B1E', 230),
};

interface PlayerNodes {
  root: Node;
  head: Node;
  pupil: Node;
  foot: Node;
}

/** Interpolated renderer for the simulation state. Owns only scene nodes. */
export class MatchView {
  readonly root: Node;
  private readonly ball: Node;
  private readonly shadow: Node;
  private readonly players: PlayerNodes[] = [];
  private ballAngle = 0;
  private lastBallX = 0;
  private baseX = 0;
  private baseY = 0;
  /** "You" marker above the local player online; -1 hides it. */
  private markerSeat = -1;
  private marker: Label | null = null;

  constructor(parent: Node) {
    this.root = makeNode('World', parent);
    this.drawField();
    this.shadow = this.makeShadow();
    this.players.push(this.makePlayer(0), this.makePlayer(1));
    this.ball = this.makeBall();
    this.drawNet(); // in front of players' arms reaching over
  }

  private drawField(): void {
    const g = makeGraphics('Field', this.root);
    // Grass extends far left/right so wide screens never show an edge.
    g.fillColor = C.grassDark;
    g.rect(-2000, -2000, WORLD_W + 4000, 2000 - 14);
    g.fill();
    g.fillColor = C.grass;
    g.rect(-2000, -14, WORLD_W + 4000, 14);
    g.fill();
    g.fillColor = C.line;
    g.rect(0, -4, WORLD_W, 4);
    g.fill();
    // Back walls (the ball bounces off them).
    g.fillColor = hex('#FFFFFF', 40);
    g.rect(-12, 0, 12, CEIL_Y / FP);
    g.rect(WORLD_W, 0, 12, CEIL_Y / FP);
    g.fill();
  }

  private drawNet(): void {
    const g = makeGraphics('Net', this.root);
    const x = NET_X / FP;
    const h = NET_H / FP;
    const half = NET_HALF / FP;
    g.lineWidth = 2;
    g.strokeColor = C.netMesh;
    for (let y = 8; y < h; y += 14) {
      g.moveTo(x - half, y);
      g.lineTo(x + half, y);
    }
    g.stroke();
    g.fillColor = C.netPost;
    g.roundRect(x - 3, 0, 6, h, 3);
    g.fill();
    g.fillColor = hex('#FFFFFF');
    g.roundRect(x - half - 1, h - 6, half * 2 + 2, 8, 3);
    g.fill();
  }

  private makeShadow(): Node {
    const g = makeGraphics('BallShadow', this.root);
    g.fillColor = C.shadow;
    g.ellipse(0, 0, BALL_R / FP, 6);
    g.fill();
    return g.node;
  }

  private makeBall(): Node {
    const r = BALL_R / FP;
    const n = circle('Ball', this.root, r, C.ball, C.outline, 2.5);
    const g = makeGraphics('Seam', n);
    g.lineWidth = 3;
    g.strokeColor = C.ballSeam;
    g.arc(-r * 1.25, 0, r * 0.95, -0.75, 0.75, true);
    g.stroke();
    g.arc(r * 1.25, 0, r * 0.95, Math.PI - 0.75, Math.PI + 0.75, true);
    g.stroke();
    return n;
  }

  private makePlayer(p: number): PlayerNodes {
    const root = makeNode(`Player${p}`, this.root);
    const shirt = p === 0 ? C.shirtA : C.shirtB;
    const skin = p === 0 ? C.skinA : C.skinB;
    const f = facing(p);

    const foot = circle('Foot', root, FOOT_KICK_R / FP, C.shoe, C.outline, 2);
    const body = circle('Body', root, BODY_R / FP, shirt, C.outline, 3);
    body.setPosition(0, BODY_OY / FP);
    const head = circle('Head', root, HEAD_R / FP, skin, C.outline, 3);
    head.setPosition(0, HEAD_OY / FP);

    // Hair cap, drawn once (the "big head" read of the genre with our own look).
    const hair = makeGraphics('Hair', head);
    hair.fillColor = p === 0 ? hex('#3D2C2E') : hex('#F2C14E');
    const hr = HEAD_R / FP;
    hair.arc(0, 0, hr, Math.PI * 0.12, Math.PI * 0.88, true);
    hair.close();
    hair.fill();

    const eye = circle('Eye', head, 11, C.eye, C.outline, 2);
    eye.setPosition(f * 14, 6);
    const pupil = circle('Pupil', eye, 5, C.pupil);
    return { root, head, pupil, foot };
  }

  setMarker(seat: number, text: string): void {
    this.markerSeat = seat;
    if (seat < 0) {
      if (this.marker) this.marker.node.active = false;
      return;
    }
    if (!this.marker) {
      this.marker = label('YouMarker', this.root, '', { size: 26, color: hex('#FFD166'), outline: hex('#0B132B'), outlineWidth: 4 });
    }
    this.marker.string = `▼ ${text}`;
    this.marker.node.active = true;
  }

  /** Places the field box inside the visible area (contain-fit) and returns the scale. */
  layout(visibleW: number, visibleH: number): number {
    const s = Math.min(visibleW / WORLD_W, visibleH / WORLD_H);
    this.root.setScale(s, s);
    const baseY = -visibleH / 2 + (visibleH - WORLD_H * s) / 2 + GROUND_PAD * s;
    this.root.setPosition((-WORLD_W * s) / 2, baseY);
    this.baseX = (-WORLD_W * s) / 2;
    this.baseY = baseY;
    return s;
  }

  /** Small camera shake (world offset in screen px), cheap and allocation-free. */
  shake(dx: number, dy: number): void {
    this.root.setPosition(this.baseX + dx, this.baseY + dy);
  }

  /** Renders the state between prev and cur, alpha in [0, 1]. */
  render(prev: Int32Array, cur: Int32Array, alpha: number, dt: number): void {
    const bx = lerp(prev[S_BALL + B_X], cur[S_BALL + B_X], alpha) / FP;
    const by = lerp(prev[S_BALL + B_Y], cur[S_BALL + B_Y], alpha) / FP;
    this.ball.setPosition(bx, by);
    // Roll visually with horizontal speed (render-only state).
    const vx = bx - this.lastBallX;
    this.lastBallX = bx;
    if (dt > 0) this.ballAngle -= (vx / (BALL_R / FP)) * 57.2958;
    this.ball.angle = this.ballAngle;

    const h = Math.max(0, by - BALL_R / FP);
    const k = Math.max(0.35, 1 - h / 520);
    this.shadow.setPosition(bx, 2);
    this.shadow.setScale(k, k);

    for (let p = 0; p < 2; p++) {
      const o = playerBase(p);
      const px = lerp(prev[o + P_X], cur[o + P_X], alpha) / FP;
      const py = lerp(prev[o + P_Y], cur[o + P_Y], alpha) / FP;
      const v = this.players[p];
      v.root.setPosition(px, py);

      const f = facing(p);
      const kf = kickFrame(cur, p);
      if (kf >= 0) {
        v.foot.setPosition((f * swingFootX(cur, p, kf)) / FP, swingFootY(cur, p, kf) / FP);
        v.foot.setScale(1, 1);
      } else {
        v.foot.setPosition((f * FOOT_REST_OX) / FP, FOOT_REST_OY / FP);
        const rs = FOOT_REST_R / FOOT_KICK_R;
        v.foot.setScale(rs, rs);
      }

      // Pupils follow the ball.
      const ex = bx - (px + f * 14);
      const ey = by - (py + HEAD_OY / FP + 6);
      const len = Math.sqrt(ex * ex + ey * ey) || 1;
      v.pupil.setPosition((ex / len) * 4, (ey / len) * 4);
      if (p === this.markerSeat && this.marker) this.marker.node.setPosition(px, py + (HEAD_OY + HEAD_R) / FP + 30);
    }
  }
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function makeBackground(parent: Node): Graphics {
  const g = makeGraphics('Sky', parent);
  return g;
}

export function paintBackground(g: Graphics, w: number, h: number): void {
  g.clear();
  g.fillColor = C.skyTop;
  g.rect(-w / 2, -h / 2, w, h);
  g.fill();
  // Soft sun + clouds, drawn on resize only.
  g.fillColor = hex('#FFFFFF', 40);
  g.circle(w * 0.32, h * 0.3, h * 0.16);
  g.fill();
  g.fillColor = hex('#FFFFFF', 200);
  for (const [cx, cy, s] of [
    [-0.3, 0.32, 1],
    [0.05, 0.38, 0.7],
    [0.38, 0.22, 0.85],
  ]) {
    const x = cx * w;
    const y = cy * h;
    const r = 28 * s;
    g.circle(x, y, r);
    g.circle(x + r * 1.1, y + r * 0.3, r * 1.25);
    g.circle(x + r * 2.3, y, r);
    g.fill();
  }
}
