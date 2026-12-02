import { Color, Graphics, Label, Node, Sprite, UITransform } from 'cc';
import {
  BALL_R,
  BODY_OY,
  CEIL_Y,
  FIELD_W,
  FIELD_W_2V2,
  FOOT_KICK_R,
  FOOT_REST_OX,
  FOOT_REST_OY,
  FOOT_REST_R,
  FP,
  HEAD_OY,
  HEAD_R,
  NET_H,
  NET_HALF,
} from '../sim/constants';
import { headRadius, kickFrame, swingFootX, swingFootY } from '../sim/match';
import { B_VX, B_VY, B_X, B_Y, P_GROUNDED, P_T_FIRE, P_T_FREEZE, P_T_SLOW, P_VX, P_VY, P_X, P_Y, S_BALL, S_FIRE, S_LAST_TOUCHER, facing, playerBase } from '../sim/state';
import { type CharacterNodes, Looks, makeCharacter } from './character';
import { paintArena } from './arena';
import { Crowd, type CrowdLayout } from './crowd';
import { BallTrail, GearFx, kitColor } from './gearfx';
import { type ImpactKind, ImpactFx } from './impact';
import { backdrop, circle, loadBackdrop, disc, hex, label, makeGraphics, makeNode, setShown } from './draw';

const BODY_OY_PX = BODY_OY / FP;
/** How long a quick-chat bubble stays up. */
const BUBBLE_SECONDS = 2.6;

interface Bubble {
  node: Node;
  g: Graphics;
  text: Label;
  emoji: Label;
  time: number;
  h: number;
}
/** Crowd fill per stadium tier: the local court is half empty, the champions' arena sold out. */
const STADIUM_FILL = [0.55, 0.72, 0.88, 0.97];

/** Painted arena placement: 2048x1152 art drawn ART_W wide; image row ART_GROUND on y = 0. */
const ART_W = 1760;
const ART_H = (ART_W * 1152) / 2048;
const ART_PX = ART_W / 2048;
const ART_GROUND = 1000;
const artTop = () => ART_GROUND * ART_PX;
/** Image pixel -> world coordinates (for placing things on the painted art). */
const imgY = (y: number) => (ART_GROUND - y) * ART_PX;
const imgXOf = (worldW: number, x: number) => worldW / 2 - ART_W / 2 + x * ART_PX;

/** World px below the ground line that are still drawn (grass/dirt). */
export const GROUND_PAD = 130;
/** Visible world box in px: x [0, court width], y [-GROUND_PAD, WORLD_TOP]. */
export const WORLD_TOP = 545;
export const WORLD_H = WORLD_TOP + GROUND_PAD;
/** Screen height kept for the thumb buttons under the court floor (design px). */
const CONTROLS_CLEAR = 190;

const C = {
  skyTop: hex('#5BC0EB'),
  grass: hex('#7BC950'),
  grassDark: hex('#5FA83A'),
  line: hex('#FFFFFF', 220),
  netPost: hex('#E9ECF5'),
  netMesh: hex('#FFFFFF', 210),
  shadow: hex('#000000', 60),
  ball: hex('#D8F04A'),
  ballSeam: hex('#FFFFFF'),
  outline: hex('#1B1B1E', 230),
};


/** Interpolated renderer for the simulation state. Owns only scene nodes. */
const TINT_NONE = new Color(255, 255, 255, 255);
const TINT_FREEZE = new Color(150, 220, 255, 255);
const TINT_SLOW = new Color(185, 240, 150, 255);
const TINT_FIRE = new Color(255, 180, 120, 255);

export class MatchView {
  readonly root: Node;
  private readonly ball: Node;
  private readonly shadow: Node;
  private readonly players: CharacterNodes[] = [];
  /** Render-only animation state per player (squash/stretch, run bob). */
  private readonly landT = [0, 0, 0, 0];
  private impactFx: ImpactFx | null = null;
  private ballPop = 0;
  /** Header thrust animation time left per player (render only). */
  private readonly nodT = [0, 0, 0, 0];
  private readonly lastY = [0, 0, 0, 0];
  private time = 0;
  private ballAngle = 0;
  crowd: Crowd | null = null;
  private art: Node | null = null;
  private crowdLayout: CrowdLayout | null = null;
  private stadium = 0;
  private lastBallX = 0;
  private baseX = 0;
  private baseY = 0;
  /** Quick-chat bubbles by seat (made on first use). */
  private readonly bubbles: (Bubble | null)[] = [null, null, null, null];
  /** "You" marker above the local player online; -1 hides it. */
  private markerSeat = -1;
  private marker: Label | null = null;

  /** Court width in world px (1v1 or the wider 2v2 court). */
  readonly worldW: number;
  /** 2 (1v1) or 4 (2v2). */
  readonly count: number;

  constructor(parent: Node, count: 2 | 4 = 2) {
    this.count = count;
    this.worldW = (count === 4 ? FIELD_W_2V2 : FIELD_W) / FP;
    this.root = makeNode('World', parent);
    this.drawField();
    this.shadow = this.makeShadow();
    for (let p = 0; p < count; p++) this.players.push(this.makePlayer(p));
    this.ball = this.makeBall();
    this.drawNet(); // in front of players' arms reaching over
  }

  private drawField(): void {
    const g = makeGraphics('Arena', this.root);
    const W = this.worldW;
    const imgX = (x: number) => imgXOf(W, x);
    paintArena(g, { worldW: W, bottom: -GROUND_PAD, top: WORLD_TOP });
    const art = backdrop('arena', this.root);
    if (art) {
      // 16:9 art, wide enough for 21:9 phones. Image row ART_GROUND (just under
      // the boards) sits on the ground line y = 0.
      art.getComponent(UITransform)!.setContentSize(ART_W, ART_H);
      art.setPosition(W / 2, artTop() - ART_H / 2);
      this.art = art;
      // Animated crowd on the painted (empty) seat rows (all stadium arts share the layout).
      this.crowdLayout = {
        rows: [
          { y: imgY(380), size: 40, shade: 150 },
          { y: imgY(440), size: 42, shade: 165 },
          { y: imgY(640), size: 48, shade: 185 },
          { y: imgY(700), size: 50, shade: 200 },
          { y: imgY(760), size: 52, shade: 215 },
          { y: imgY(820), size: 54, shade: 230 },
        ],
        xFrom: imgX(60),
        xTo: imgX(1990),
        step: 36,
        aisles: [
          [imgX(520), imgX(625)],
          [imgX(975), imgX(1065)],
          [imgX(1435), imgX(1530)],
        ],
      };
      this.crowd = new Crowd(this.root, { ...this.crowdLayout, fill: STADIUM_FILL[0] });
    }
    // Glass end walls (the ball bounces off them).
    g.fillColor = hex('#BFE9FF', 45);
    g.rect(-10, 0, 10, CEIL_Y / FP);
    g.rect(W, 0, 10, CEIL_Y / FP);
    g.fill();
  }

  private drawNet(): void {
    const g = makeGraphics('Net', this.root);
    const x = this.worldW / 2;
    const h = NET_H / FP;
    const half = NET_HALF / FP;
    // Dark outline first so the net reads against the crowd behind it.
    g.fillColor = hex('#0B132B');
    g.roundRect(x - half - 4, -2, half * 2 + 8, h + 8, 5);
    g.fill();
    g.fillColor = hex('#1C2C52');
    g.rect(x - half, 0, half * 2, h - 4);
    g.fill();
    g.lineWidth = 2;
    g.strokeColor = C.netMesh;
    for (let y = 8; y < h; y += 12) {
      g.moveTo(x - half, y);
      g.lineTo(x + half, y);
    }
    g.stroke();
    g.fillColor = C.netPost;
    g.roundRect(x - 2, 0, 4, h, 2);
    g.fill();
    // White top tape.
    g.fillColor = hex('#FFFFFF');
    g.roundRect(x - half - 3, h - 8, half * 2 + 6, 10, 4);
    g.fill();
  }

  private makeShadow(): Node {
    const n = disc('BallShadow', this.root, BALL_R / FP, C.shadow);
    n.getComponent(UITransform)!.setContentSize((BALL_R / FP) * 2, 12);
    return n;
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

  private makePlayer(p: number, look = p, size = 100): CharacterNodes {
    const c = makeCharacter(this.root, Looks[look % Looks.length], facing(p), 'Player' + p);
    // Size stat: the figure grows around the head centre, like the collision circle.
    c.head.setScale(size / 100, size / 100);
    this.headScale[p] = size / 100;
    return c;
  }

  private looks = [0, 1, 2, 3];
  private sizes = [100, 100, 100, 100];
  /** Smoothed drawn head scale per player (size stat + big head / shrink). */
  private readonly headScale = [1, 1, 1, 1];
  /** Accessory effect variants per player (0 = none). */
  private readonly gear = [
    { trail: 0, shoefx: 0, celebrate: 0, glasses: 0, kit: 0 },
    { trail: 0, shoefx: 0, celebrate: 0, glasses: 0, kit: 0 },
    { trail: 0, shoefx: 0, celebrate: 0, glasses: 0, kit: 0 },
    { trail: 0, shoefx: 0, celebrate: 0, glasses: 0, kit: 0 },
  ];
  private trail: BallTrail | null = null;
  private gearFx: GearFx | null = null;

  /** Shows the given character looks on the left (A) and right (B) side. */
  /** Accessory looks/effects for both players (variants; 0 = none). */
  setGear(p: number, g: { trail: number; shoefx: number; celebrate: number; glasses: number; kit?: number }): void {
    this.gear[p] = { ...g, kit: g.kit ?? 0 };
    this.players[p].setGlasses(g.glasses);
    this.players[p].setKit(kitColor(g.kit ?? 0));
  }

  /** A shot or aimed header: flash and sparks at the ball, the ball pops. */
  impact(cur: Int32Array, kind: ImpactKind): void {
    const bx = cur[S_BALL + B_X] / FP;
    const by = cur[S_BALL + B_Y] / FP;
    const vx = cur[S_BALL + B_VX];
    const vy = cur[S_BALL + B_VY];
    const len = Math.sqrt(vx * vx + vy * vy) || 1;
    this.impactFx?.hit(bx, by, vx / len, vy / len, kind, Math.min(1, len / 5200));
    this.ballPop = BALL_POP;
  }

  /** An aimed header happened (events of this frame): the player whose head is nearest the ball thrusts it. */
  headShot(cur: Int32Array): void {
    const bx = cur[S_BALL + B_X] / FP;
    const by = cur[S_BALL + B_Y] / FP;
    let best = -1;
      let bestD = Infinity;
      for (let p = 0; p < this.count; p++) {
        const o = playerBase(p);
        const dx = cur[o + P_X] / FP - bx;
        const dy = cur[o + P_Y] / FP + HEAD_OY / FP - by;
        const d = dx * dx + dy * dy;
        if (d < bestD) {
          bestD = d;
          best = p;
        }
      }
    if (best >= 0) this.nodT[best] = NOD_TIME;
  }

  /** Point celebration in the winner's style, above their head. */
  celebrate(p: number, cur: Int32Array): void {
    const o = playerBase(p);
    this.gearFx?.celebrate(cur[o + P_X] / FP, cur[o + P_Y] / FP + 160, Math.max(1, this.gear[p].celebrate));
  }

  setLooks(a: number, b: number, sizeA = 100, sizeB = 100): void {
    this.setLook(0, a, sizeA);
    this.setLook(1, b, sizeB);
  }

  /** Character look and size stat of player p. */
  setLook(p: number, look: number, size = 100): void {
    if (p >= this.count || (this.looks[p] === look && this.sizes[p] === size)) return;
    const old = this.players[p];
    const idx = old.root.getSiblingIndex();
    old.root.destroy();
    const c = this.makePlayer(p, look, size);
    c.root.setSiblingIndex(idx);
    this.players[p] = c;
    c.setGlasses(this.gear[p].glasses);
    c.setKit(kitColor(this.gear[p].kit));
    this.looks[p] = look;
    this.sizes[p] = size;
  }

  /**
   * Quick chat: a speech bubble over a player's head for a few seconds.
   * Emojis are drawn big with the system font (colour glyphs on every platform).
   */
  showBubble(seat: number, s: string, emoji: boolean): void {
    if (seat < 0 || seat >= this.count || !s) return;
    let b = this.bubbles[seat];
    if (!b) {
      const node = makeNode('Bubble', this.root);
      const g = makeGraphics('Box', node);
      const text = label('Text', node, '', { size: 30, color: hex('#1A1D24') });
      text.overflow = Label.Overflow.SHRINK;
      text.enableWrapText = false;
      const em = label('Emoji', node, '', { size: 64 });
      em.useSystemFont = true;
      em.font = null;
      em.isBold = false;
      em.fontSize = 64;
      em.lineHeight = 76;
      b = { node, g, text, emoji: em, time: 0, h: 0 };
      this.bubbles[seat] = b;
    }
    const l = emoji ? b.emoji : b.text;
    setShown(b.emoji.node, emoji);
    setShown(b.text.node, !emoji);
    l.string = s;
    const w = emoji ? 104 : Math.min(500, Math.max(160, Array.from(s).length * 25 + 56));
    const h = emoji ? 96 : 66;
    b.h = h;
    const g = b.g;
    g.clear();
    g.fillColor = hex('#0E0F12');
    g.roundRect(-w / 2 - 4, -h / 2 - 4, w + 8, h + 8, 26);
    g.fill();
    g.moveTo(-16, -h / 2 - 2);
    g.lineTo(0, -h / 2 - 26);
    g.lineTo(16, -h / 2 - 2);
    g.close();
    g.fill();
    g.fillColor = hex('#FFFFFF');
    g.roundRect(-w / 2, -h / 2, w, h, 22);
    g.fill();
    g.moveTo(-11, -h / 2 + 1);
    g.lineTo(0, -h / 2 - 19);
    g.lineTo(11, -h / 2 + 1);
    g.close();
    g.fill();
    l.node.getComponent(UITransform)!.setContentSize(w - 16, h);
    b.time = BUBBLE_SECONDS;
    b.node.setScale(0.3, 0.3);
    setShown(b.node, true);
  }

  private placeBubble(p: number, px: number, py: number, dt: number): void {
    const b = this.bubbles[p];
    if (!b || b.time <= 0) return;
    b.time -= dt;
    if (b.time <= 0) {
      setShown(b.node, false);
      return;
    }
    // Pop in, hold, shrink away.
    const age = BUBBLE_SECONDS - b.time;
    const k = age < 0.18 ? 0.3 + (age / 0.18) * 0.85 : age < 0.3 ? 1.15 - ((age - 0.18) / 0.12) * 0.15 : b.time < 0.2 ? b.time / 0.2 : 1;
    b.node.setScale(k, k);
    const lift = p === this.markerSeat ? 40 : 0;
    b.node.setPosition(px, py + (HEAD_OY + HEAD_R) / FP + 52 + b.h / 2 + lift);
  }

  setMarker(seat: number, text: string): void {
    this.markerSeat = seat;
    if (seat < 0) {
      if (this.marker) setShown(this.marker.node, false);
      return;
    }
    if (!this.marker) {
      this.marker = label('YouMarker', this.root, '', { size: 26, color: hex('#FFD166'), outline: hex('#0B132B'), outlineWidth: 4 });
    }
    this.marker.string = `▼ ${text}`;
    setShown(this.marker.node, true);
  }

  /**
   * Stadium tier 0..3 (meta/progress.ts stadiumFor): a grander painting and a
   * fuller crowd. The art loads on demand; tier 0 is the boot arena.
   */
  setStadium(tier: number): void {
    if (tier === this.stadium || !this.art || !this.crowdLayout) return;
    this.stadium = tier;
    const art = this.art;
    void loadBackdrop(tier === 0 ? 'arena' : (`arena${tier}` as 'arena1')).then((sf) => {
      if (sf && art.isValid && this.stadium === tier) art.getComponent(Sprite)!.spriteFrame = sf;
    });
    const old = this.crowd;
    const idx = old ? old.root.getSiblingIndex() : -1;
    old?.root.destroy();
    this.crowd = new Crowd(this.root, { ...this.crowdLayout, fill: STADIUM_FILL[tier] ?? 0.88 });
    if (idx >= 0) this.crowd.root.setSiblingIndex(idx);
  }

  /** Places the field box inside the visible area (contain-fit) and returns the scale. */
  layout(visibleW: number, visibleH: number): number {
    // The court floor stays above the thumb buttons (wide phones made the
    // players stand behind them): the world shrinks a little if needed.
    const s = Math.min(visibleW / this.worldW, visibleH / WORLD_H, (visibleH - CONTROLS_CLEAR) / WORLD_TOP);
    this.root.setScale(s, s);
    const baseY = Math.max(-visibleH / 2 + (visibleH - WORLD_H * s) / 2 + GROUND_PAD * s, -visibleH / 2 + CONTROLS_CLEAR);
    this.root.setPosition((-this.worldW * s) / 2, baseY);
    this.baseX = (-this.worldW * s) / 2;
    this.baseY = baseY;
    return s;
  }

  /** Small camera shake (world offset in screen px), cheap and allocation-free. */
  shake(dx: number, dy: number): void {
    this.root.setPosition(this.baseX + dx, this.baseY + dy);
  }

  /** Renders the state between prev and cur, alpha in [0, 1]. */
  render(prev: Int32Array, cur: Int32Array, alpha: number, dt: number): void {
    this.time += dt;
    this.crowd?.update(dt);
    if (!this.trail) {
      // Behind the ball and players: created on first render, under the world root.
      this.trail = new BallTrail(this.root);
      this.trail.root?.setSiblingIndex(this.ball.getSiblingIndex());
      this.gearFx = new GearFx(this.root);
      this.impactFx = new ImpactFx(this.root);
    }
    const bx = lerp(prev[S_BALL + B_X], cur[S_BALL + B_X], alpha) / FP;
    const by = lerp(prev[S_BALL + B_Y], cur[S_BALL + B_Y], alpha) / FP;
    this.ball.setPosition(bx, by);
    const hitter = cur[S_LAST_TOUCHER];
    const bvx = cur[S_BALL + B_VX];
    const bvy = cur[S_BALL + B_VY];
    this.trail.update(bx, by, hitter >= 0 ? this.gear[hitter].trail : 0, Math.abs(bvx) + Math.abs(bvy) > FAST_BALL, cur[S_FIRE] === 1);
    this.gearFx!.update(dt);
    this.impactFx?.update(dt);
    // Contact pop: the ball swells for a moment when struck.
    if (this.ballPop > 0) this.ballPop = Math.max(0, this.ballPop - dt);
    const pop = 1 + 0.32 * (this.ballPop / BALL_POP);
    this.ball.setScale(pop, pop);
    // Roll visually with horizontal speed (render-only state).
    const vx = bx - this.lastBallX;
    this.lastBallX = bx;
    if (dt > 0) this.ballAngle -= (vx / (BALL_R / FP)) * 57.2958;
    this.ball.angle = this.ballAngle;

    const h = Math.max(0, by - BALL_R / FP);
    const k = Math.max(0.35, 1 - h / 520);
    this.shadow.setPosition(bx, 2);
    this.shadow.setScale(k, k);

    for (let p = 0; p < this.count; p++) {
      const o = playerBase(p);
      const px = lerp(prev[o + P_X], cur[o + P_X], alpha) / FP;
      const py = lerp(prev[o + P_Y], cur[o + P_Y], alpha) / FP;
      const v = this.players[p];
      v.root.setPosition(px, py);

      const f = facing(p);
      const kf = kickFrame(cur, p);
      this.animate(p, v, cur, py, kf, f, dt);
      // Power effects: head size follows the hit circle; a colour wash shows the state.
      const target = headRadius(cur, p) / HEAD_R;
      const hs = this.headScale[p] + (target - this.headScale[p]) * Math.min(1, dt * 10);
      this.headScale[p] = hs;
      v.head.setScale(hs, hs);
      v.setTint(cur[o + P_T_FREEZE] > 0 ? TINT_FREEZE : cur[o + P_T_SLOW] > 0 ? TINT_SLOW : cur[o + P_T_FIRE] > 0 ? TINT_FIRE : TINT_NONE);
      if (cur[o + P_GROUNDED] === 1 && cur[o + P_VX] !== 0) this.gearFx!.run(p, px, py, cur[o + P_VX] > 0 ? 1 : -1, this.gear[p].shoefx, dt);
      // Shoe: follows the swing path and tips up through the kick. Scale keeps
      // the facing sign so painted shoes stay mirrored for the right player.
      if (kf >= 0) {
        v.foot.setPosition((f * swingFootX(cur, p, kf)) / FP, swingFootY(cur, p, kf) / FP);
        v.foot.setScale(f, 1);
        v.foot.angle = f * Math.sin((kf / 16) * Math.PI) * 38;
      } else {
        v.foot.setPosition((f * FOOT_REST_OX) / FP, FOOT_REST_OY / FP);
        const rs = Math.max(0.85, FOOT_REST_R / FOOT_KICK_R);
        v.foot.setScale(f * rs, rs);
        v.foot.angle = 0;
      }
      // Kick pose only while the swing is active.
      v.setEffort(kf >= 0);

      // Pupils follow the ball.
      const ex = bx - (px + f * 14);
      const ey = by - (py + HEAD_OY / FP + 6);
      const len = Math.sqrt(ex * ex + ey * ey) || 1;
      v.pupil.setPosition((ex / len) * 4, (ey / len) * 4);
      if (p === this.markerSeat && this.marker) this.marker.node.setPosition(px, py + (HEAD_OY + HEAD_R) / FP + 30);
      this.placeBubble(p, px, py, dt);
    }
  }

  /**
   * Procedural animation on top of the simulated position (render-only, never
   * feeds back into the simulation): run bob, jump stretch, landing squash,
   * lean into a swing. The same rules will drive the AI-made sprite parts.
   */
  private animate(p: number, v: CharacterNodes, cur: Int32Array, py: number, kf: number, f: number, dt: number): void {
    const o = playerBase(p);
    const grounded = cur[o + P_Y] === 0;
    const vx = cur[o + P_VX];
    const vy = cur[o + P_VY];

    if (grounded && this.lastY[p] > 0.5) this.landT[p] = LAND_TIME;
    this.lastY[p] = py;
    if (this.landT[p] > 0) this.landT[p] = Math.max(0, this.landT[p] - dt);

    let sx = 1;
    let sy = 1;
    if (this.landT[p] > 0) {
      const k = this.landT[p] / LAND_TIME;
      sx = 1 + 0.16 * k;
      sy = 1 - 0.16 * k;
    } else if (!grounded) {
      const k = Math.min(1, Math.abs(vy) / 3000);
      sx = 1 - 0.07 * k;
      sy = 1 + 0.07 * k;
    }
    v.root.setScale(sx, sy);

    // Run bob: the head lags the body a little, which reads as weight.
    const running = grounded && vx !== 0;
    const bob = running ? Math.abs(Math.sin(this.time * Math.PI * RUN_BOB_HZ)) * 5 : 0;
    const lean = kf >= 0 ? f * Math.sin((kf / 16) * Math.PI) * 7 : running ? Math.sign(vx) * 2.5 : 0;
    v.body.setPosition(lean * 0.4, BODY_OY_PX + bob * 0.6);
    // The figure hangs from the head pivot: lift the pivot with the head scale so the feet stay on the ground.
    // Header thrust: the head snaps forward and down, then back (body follows a little).
    let nodX = 0;
    let nodY = 0;
    let nodA = 0;
    if (this.nodT[p] > 0) {
      this.nodT[p] = Math.max(0, this.nodT[p] - dt);
      const k = Math.sin((1 - this.nodT[p] / NOD_TIME) * Math.PI);
      nodX = f * k * 14;
      nodY = -k * 6;
      nodA = -f * k * 26;
      v.body.setPosition(lean * 0.4 + nodX * 0.35, BODY_OY_PX + bob * 0.6);
    }
    v.head.setPosition(lean + nodX, (HEAD_OY / FP) * this.headScale[p] + bob + nodY);
    v.head.angle = -lean * 1.4 + nodA;
  }
}

const RUN_BOB_HZ = 3.2;
/** Ball speed (|vx|+|vy|, sub-px/tick) from which a plain speed streak shows. */
const FAST_BALL = 4200;
const BALL_POP = 0.1;
const NOD_TIME = 0.22;
const LAND_TIME = 0.14;

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function makeBackground(parent: Node): Graphics {
  const g = makeGraphics('Sky', parent);
  return g;
}

export function paintBackground(g: Graphics, w: number, h: number): void {
  // Letterbox colour around the arena (matches its sky / bottom strip).
  g.clear();
  g.fillColor = hex('#0B1438');
  g.rect(-w / 2, -h / 2, w, h);
  g.fill();
}
