import { Color, Node } from 'cc';
import { BODY_OY, BODY_R, FOOT_KICK_R, FP, HEAD_OY, HEAD_R } from '../sim/constants';
import { circle, hex, makeGraphics, makeNode } from './draw';

/**
 * Character look. Today: vector placeholder parts. The AI art pipeline will
 * replace these with sprite parts (head, body, shoe) using the same anchors,
 * so gameplay code never changes.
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

const OUTLINE = hex('#1B1B1E', 230);

export interface CharacterNodes {
  readonly root: Node;
  readonly head: Node;
  readonly body: Node;
  readonly pupil: Node;
  readonly foot: Node;
}

/** Builds a character facing `facing` (+1 right, -1 left). Feet point is the node origin. */
export function makeCharacter(parent: Node, look: CharacterLook, facing: number, name = 'Character'): CharacterNodes {
  const root = makeNode(name, parent);
  const foot = circle('Foot', root, FOOT_KICK_R / FP, look.shoe, OUTLINE, 2);
  const body = circle('Body', root, BODY_R / FP, look.shirt, OUTLINE, 3);
  body.setPosition(0, BODY_OY / FP);
  const head = makeHead(root, look, facing);
  head.node.setPosition(0, HEAD_OY / FP);
  return { root, head: head.node, body, pupil: head.pupil, foot };
}

/** Just the head (avatars, scoreboard). Radius = HEAD_R. */
export function makeHead(parent: Node, look: CharacterLook, facing: number): { node: Node; pupil: Node } {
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
