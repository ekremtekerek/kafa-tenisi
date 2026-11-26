import { Color, Node, Sprite, SpriteFrame, UITransform, resources } from 'cc';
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
];

/** Painted head size (world px; square art incl. collar) and its centre height. */
const HEAD_ART = 156;
const HEAD_ART_Y = 106;
const SHOE_ART = 76;

interface Art {
  head: SpriteFrame;
  effort: SpriteFrame;
  shoe: SpriteFrame;
}
const arts = new Map<string, Art>();

function loadFrame(path: string): Promise<SpriteFrame | null> {
  return new Promise((resolve) => resources.load(`${path}/spriteFrame`, SpriteFrame, (err, sf) => resolve(err ? null : sf)));
}

/** Loads the painted parts of every look; missing art silently keeps the vector fallback. */
export async function loadCharacterArt(): Promise<void> {
  await Promise.all(
    Looks.map(async (l) => {
      const [head, effort, shoe] = await Promise.all([
        loadFrame(`chars/${l.id}/head`),
        loadFrame(`chars/${l.id}/head-effort`),
        loadFrame(`chars/${l.id}/shoe`),
      ]);
      if (head && shoe) arts.set(l.id, { head, effort: effort ?? head, shoe });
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
  /** Switches to the effort face (kicks, jumps); no-op for vector looks. */
  setEffort(on: boolean): void;
}

function sprite(name: string, parent: Node, frame: SpriteFrame, size: number): Sprite {
  const n = makeNode(name, parent, size, size);
  const sp = n.addComponent(Sprite);
  sp.sizeMode = Sprite.SizeMode.CUSTOM;
  sp.spriteFrame = frame;
  n.getComponent(UITransform)!.setContentSize(size, size);
  return sp;
}

/** Builds a character facing `facing` (+1 right, -1 left). Feet point is the node origin. */
export function makeCharacter(parent: Node, look: CharacterLook, facing: number, name = 'Character'): CharacterNodes {
  const root = makeNode(name, parent);
  const art = arts.get(look.id);
  if (art) {
    // Painted: big head with collar + one shoe (the art faces right; mirror for the left side).
    const shoe = sprite('Foot', root, art.shoe, SHOE_ART);
    shoe.node.setScale(facing, 1);
    const body = makeNode('Body', root);
    body.setPosition(0, BODY_OY / FP);
    const headNode = makeNode('Head', root);
    headNode.setPosition(0, HEAD_OY / FP);
    const face = sprite('Face', headNode, art.head, HEAD_ART);
    face.node.setPosition(0, HEAD_ART_Y - HEAD_OY / FP);
    face.node.setScale(facing, 1);
    // The shoe is drawn in front of the head, right under the collar (genre read).
    shoe.node.setSiblingIndex(root.children.length - 1);
    let effort = false;
    return {
      root,
      head: headNode,
      body,
      pupil: makeNode('Pupil', headNode),
      foot: shoe.node,
      setEffort(on: boolean) {
        if (on === effort) return;
        effort = on;
        face.spriteFrame = on ? art.effort : art.head;
      },
    };
  }
  const foot = circle('Foot', root, FOOT_KICK_R / FP, look.shoe, OUTLINE, 2);
  const body = circle('Body', root, BODY_R / FP, look.shirt, OUTLINE, 3);
  body.setPosition(0, BODY_OY / FP);
  const head = makeHead(root, look, facing);
  head.node.setPosition(0, HEAD_OY / FP);
  return { root, head: head.node, body, pupil: head.pupil, foot, setEffort: () => {} };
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
