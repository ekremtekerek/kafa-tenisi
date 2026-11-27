import { Color, Graphics, JsonAsset, Node, Sprite, SpriteFrame, UITransform, resources } from 'cc';
import { BODY_OY, BODY_R, FOOT_KICK_R, FP, HEAD_OY, HEAD_R } from '../sim/constants';
import { circle, hex, makeGraphics, makeNode } from './draw';

/**
 * Character look. Painted parts (AI pipeline: tools/art) are used when
 * loaded: a big head with collar (neutral + effort faces) and one shoe. The
 * vector circles remain the fallback, so gameplay never depends on art.
 */
export interface CharacterLook {
  readonly id: string;
  readonly skin: Color;
  readonly shirt: Color;
  readonly hair: Color;
  readonly shoe: Color;
}

export const Looks: readonly CharacterLook[] = [
  { id: 'deniz', skin: hex('#F5C6A5'), shirt: hex('#FF6B57'), hair: hex('#3D2C2E'), shoe: hex('#22223B') },
  { id: 'kofi', skin: hex('#9C6B4E'), shirt: hex('#2EC4B6'), hair: hex('#F2C14E'), shoe: hex('#22223B') },
  { id: 'ravi', skin: hex('#A8744F'), shirt: hex('#FF8C1A'), hair: hex('#1B1B1E'), shoe: hex('#22223B') },
  { id: 'yuki', skin: hex('#F6D3B8'), shirt: hex('#8E1B3A'), hair: hex('#7A1F35'), shoe: hex('#22223B') },
  { id: 'bruno', skin: hex('#C98B5E'), shirt: hex('#9BE22E'), hair: hex('#F0D27A'), shoe: hex('#22223B') },
  { id: 'lena', skin: hex('#F7D6C4'), shirt: hex('#1B1B1E'), hair: hex('#FF6FB5'), shoe: hex('#22223B') },
  { id: 'anya', skin: hex('#F6DCCB'), shirt: hex('#7B3FD1'), hair: hex('#EDE6D6'), shoe: hex('#22223B') },
  { id: 'mateo', skin: hex('#E8B896'), shirt: hex('#56B4F0'), hair: hex('#F2F2F2'), shoe: hex('#22223B') },
];

/**
 * Painted figure: head + collar + boot drawn as ONE piece (two poses), square
 * art bottom-aligned so the boot sits on the ground. Size in world px.
 */
const FIGURE_ART = 182;

interface Art {
  /** Head-only art for avatars and the scoreboard. */
  head: SpriteFrame;
  idle: SpriteFrame;
  kick: SpriteFrame;
  /** Greyscale kit-colour layers per pose (tools/art/shoe-mask.mjs), tinted at runtime. */
  kitIdle: SpriteFrame | null;
  kitKick: SpriteFrame | null;
  /** Kick pose alignment (tools/art/char-meta.mjs): keeps the head still. */
  kickScale: number;
  kickDx: number;
  kickDy: number;
}
const arts = new Map<string, Art>();

/** Eye midpoint of each character in its idle art (0..1 from the left / top). */
const EYES: Record<string, [number, number]> = {
  deniz: [0.53, 0.4],
  kofi: [0.58, 0.46],
  ravi: [0.54, 0.375],
  yuki: [0.54, 0.36],
  bruno: [0.58, 0.36],
  lena: [0.555, 0.39],
  anya: [0.575, 0.39],
  mateo: [0.575, 0.38],
};
/** Glasses art: 256 px squares drawn at 230/512 of the figure, anchored at the lens centre. */
const GLASSES_SCALE = 196 / 256 / 512;
const glassesArt = new Map<number, SpriteFrame>();
let glassesMeta: Record<string, { ax: number; ay: number; hx?: number; hy?: number; arm?: string }> = {};
/** Where the temple arm rests: the top of the ear (or the hair line over it), idle art 0..1. */
const EARS: Record<string, [number, number]> = {
  deniz: [0.315, 0.425],
  kofi: [0.34, 0.47],
  ravi: [0.315, 0.39],
  yuki: [0.335, 0.375],
  bruno: [0.34, 0.38],
  lena: [0.315, 0.405],
  anya: [0.295, 0.405],
  mateo: [0.29, 0.395],
};

/** Glasses art for UI cards (null if missing). */
export function glassesFrame(n: number): SpriteFrame | null {
  return glassesArt.get(n) ?? null;
}

export async function loadAccessoryArt(): Promise<void> {
  await Promise.all([
    ...Array.from({ length: 12 }, (_, i) => i + 1).map(async (n) => {
      const f = await loadFrame(`acc/glasses/${n}`);
      if (f) glassesArt.set(n, f);
    }),
    new Promise<void>((resolve) =>
      resources.load('acc/glasses/meta', JsonAsset, (err, j) => {
        if (!err && j) glassesMeta = j.json as Record<string, { ax: number; ay: number }>;
        resolve();
      }),
    ),
  ]);
}

function loadFrame(path: string): Promise<SpriteFrame | null> {
  return new Promise((resolve) => resources.load(`${path}/spriteFrame`, SpriteFrame, (err, sf) => resolve(err ? null : sf)));
}

/** Loads the painted parts of every look; missing art silently keeps the vector fallback. */
export async function loadCharacterArt(): Promise<void> {
  await Promise.all(
    Looks.map(async (l) => {
      const [head, idle, kick, meta, kitIdle, kitKick] = await Promise.all([
        loadFrame(`chars/${l.id}/head`),
        loadFrame(`chars/${l.id}/idle`),
        loadFrame(`chars/${l.id}/kick`),
        new Promise<{ kickScale?: number; kickDx?: number; kickDy?: number }>((resolve) =>
          resources.load(`chars/${l.id}/meta`, JsonAsset, (err, j) => resolve(err || !j ? {} : (j.json as object))),
        ),
        loadFrame(`chars/${l.id}/kit_idle`),
        loadFrame(`chars/${l.id}/kit_kick`),
      ]);
      if (head && idle) {
        arts.set(l.id, {
          head,
          idle,
          kick: kick ?? idle,
          kitIdle,
          kitKick: kick ? kitKick : kitIdle,
          kickScale: kick ? meta.kickScale ?? 1 : 1,
          kickDx: kick ? meta.kickDx ?? 0 : 0,
          kickDy: kick ? meta.kickDy ?? 0 : 0,
        });
      }
    }),
  );
}

const OUTLINE = hex('#1B1B1E', 230);

export interface CharacterNodes {
  readonly root: Node;
  readonly head: Node;
  readonly body: Node;
  readonly pupil: Node;
  readonly foot: Node;
  /** Switches to the kick pose (painted) — no-op for vector looks. */
  setEffort(on: boolean): void;
  /** Colour wash for power effects (white = none). */
  setTint(c: Color): void;
  /** Wears glasses variant n (0 = none). */
  setGlasses(n: number): void;
  /** Kit (shoe + collar) colour, null = the original. */
  setKit(c: Color | null): void;
}

function sprite(name: string, parent: Node, frame: SpriteFrame, size: number): Sprite {
  const n = makeNode(name, parent, size, size);
  const sp = n.addComponent(Sprite);
  sp.sizeMode = Sprite.SizeMode.CUSTOM;
  sp.trim = false; // keep the padded square: trimming would stretch the art
  sp.spriteFrame = frame;
  n.getComponent(UITransform)!.setContentSize(size, size);
  return sp;
}

/** Builds a character facing `facing` (+1 right, -1 left). Feet point is the node origin. */
export function makeCharacter(parent: Node, look: CharacterLook, facing: number, name = 'Character', glasses = 0): CharacterNodes {
  const root = makeNode(name, parent);
  const art = arts.get(look.id);
  if (art) {
    // Painted: one figure (head + collar + boot). It hangs under a pivot at
    // head height, so the view's head bob/lean/tilt moves the whole figure
    // and tilts it around the head like a bobblehead. Art faces right.
    const pivot = makeNode('Head', root);
    pivot.setPosition(0, HEAD_OY / FP);
    const fig = sprite('Figure', pivot, art.idle, FIGURE_ART);
    fig.node.getComponent(UITransform)!.setAnchorPoint(0.5, 0);
    fig.node.setPosition(0, -HEAD_OY / FP);
    fig.node.setScale(facing, 1);
    let kick = false;
    // Glasses hang on the head pivot (the head stays put in both poses), at the
    // eye midpoint measured on the idle art, mirrored with the facing.
    let glassesNode: Node | null = null;
    let shadowNode: Node | null = null;
    let armNode: Node | null = null;
    const setGlasses = (n: number) => {
      glassesNode?.destroy();
      shadowNode?.destroy();
      armNode?.destroy();
      glassesNode = null;
      shadowNode = null;
      armNode = null;
      const gf = glassesArt.get(n);
      const eye = EYES[look.id];
      if (!gf || !eye) return;
      const side = gf.originalSize.width * GLASSES_SCALE * FIGURE_ART;
      // A soft contact shadow under the frame so it sits on the face, not on top of the picture.
      // Temple arm: from the frame hinge back to this character's ear, drawn under the frame.
      const ear = EARS[look.id];
      const m0 = glassesMeta[String(n)];
      if (ear && m0?.hx !== undefined && m0.hy !== undefined) {
        const gx = facing * (eye[0] - 0.5) * FIGURE_ART;
        const gy = -HEAD_OY / FP + (1 - eye[1]) * FIGURE_ART;
        const hx = gx + facing * (m0.hx - m0.ax) * side;
        const hy = gy + (m0.ay - m0.hy) * side;
        const ex = facing * (ear[0] - 0.5) * FIGURE_ART;
        const ey = -HEAD_OY / FP + (1 - ear[1]) * FIGURE_ART;
        const w = FIGURE_ART * 0.016;
        const arm = makeGraphics('GlassesArm', pivot);
        arm.lineCap = Graphics.LineCap.ROUND;
        arm.strokeColor = new Color(30, 10, 10, 255);
        arm.lineWidth = w + FIGURE_ART * 0.009;
        arm.moveTo(hx, hy);
        arm.lineTo(ex, ey);
        arm.stroke();
        arm.strokeColor = hex(m0.arm ?? '#2A2A30');
        arm.lineWidth = w;
        arm.moveTo(hx, hy);
        arm.lineTo(ex + facing * w * 0.4, ey);
        arm.stroke();
        armNode = arm.node;
      }
      const sh = sprite('GlassesShadow', pivot, gf, side);
      sh.color = new Color(40, 16, 8, 95);
      const gs = sprite('Glasses', pivot, gf, side);
      const m = glassesMeta[String(n)] ?? { ax: 0.5, ay: 0.5 };
      gs.node.getComponent(UITransform)!.setAnchorPoint(m.ax, 1 - m.ay);
      gs.node.setPosition(facing * (eye[0] - 0.5) * FIGURE_ART, -HEAD_OY / FP + (1 - eye[1]) * FIGURE_ART);
      gs.node.setScale(facing, 1);
      sh.node.getComponent(UITransform)!.setAnchorPoint(m.ax, 1 - m.ay);
      sh.node.setPosition(gs.node.position.x + facing * 2, gs.node.position.y - 6);
      sh.node.setScale(facing, 1);
      shadowNode = sh.node;
      glassesNode = gs.node;
    };
    setGlasses(glasses);
    // Kit colour: the greyscale layer of this pose, same size and anchor as the figure, tinted.
    let kitSprite: Sprite | null = null;
    const setKit = (c: Color | null) => {
      if (!c || !art.kitIdle) {
        kitSprite?.node.destroy();
        kitSprite = null;
        return;
      }
      if (!kitSprite) {
        kitSprite = sprite('Kit', fig.node, (kick ? art.kitKick : art.kitIdle) ?? art.kitIdle, FIGURE_ART);
        kitSprite.node.getComponent(UITransform)!.setAnchorPoint(0.5, 0);
      }
      kitSprite.color = c;
    };
    return {
      setKit,
      setGlasses,
      root,
      head: pivot,
      body: makeNode('Body', root),
      pupil: makeNode('Pupil', pivot),
      foot: makeNode('Foot', root),
      setEffort(on: boolean) {
        if (on === kick) return;
        kick = on;
        fig.spriteFrame = on ? art.kick : art.idle;
        if (kitSprite) kitSprite.spriteFrame = (on ? art.kitKick : art.kitIdle) ?? kitSprite.spriteFrame;
        // Same head size and place in both poses (measured from the art).
        const k = on ? art.kickScale : 1;
        fig.node.setScale(facing * k, k);
        fig.node.setPosition(on ? facing * art.kickDx * FIGURE_ART : 0, -HEAD_OY / FP + (on ? art.kickDy * FIGURE_ART : 0));
      },
      setTint(c: Color) {
        if (!fig.color.equals(c)) fig.color = c;
      },
    };
  }
  const foot = circle('Foot', root, FOOT_KICK_R / FP, look.shoe, OUTLINE, 2);
  const body = circle('Body', root, BODY_R / FP, look.shirt, OUTLINE, 3);
  body.setPosition(0, BODY_OY / FP);
  const head = makeHead(root, look, facing);
  head.node.setPosition(0, HEAD_OY / FP);
  return { root, head: head.node, body, pupil: head.pupil, foot, setEffort: () => {}, setTint: () => {}, setGlasses: () => {}, setKit: () => {} };
}

/** Just the head (avatars, scoreboard). Uses the painted head when loaded. */
export function makeHead(parent: Node, look: CharacterLook, facing: number): { node: Node; pupil: Node } {
  const art = arts.get(look.id);
  if (art) {
    const node = makeNode('Head', parent);
    const s = sprite('Face', node, art.head, (HEAD_R / FP) * 2.6);
    s.node.setScale(facing, 1);
    s.node.setPosition(0, -6);
    return { node, pupil: makeNode('Pupil', node) };
  }
  const r = HEAD_R / FP;
  const node = circle('Head', parent, r, look.skin, OUTLINE, 3);
  const hair = makeGraphics('Hair', node);
  hair.fillColor = look.hair;
  hair.arc(0, 0, r, Math.PI * 0.12, Math.PI * 0.88, true);
  hair.close();
  hair.fill();
  const eye = circle('Eye', node, 11, hex('#FFFFFF'), OUTLINE, 2);
  eye.setPosition(facing * 14, 6);
  const pupil = circle('Pupil', eye, 5, hex('#1B1B1E'));
  return { node, pupil };
}
