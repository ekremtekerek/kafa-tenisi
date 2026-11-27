import { Label, Node, UITransform, Vec3, tween, Tween } from 'cc';
import { isShown, makeNode, setShown } from '../draw';
import { ButtonGroup } from './widgets';

/** Visible area in canvas-centered design px, with the safe-area insets applied. */
export interface Frame {
  w: number;
  h: number;
  left: number;
  right: number;
  top: number;
  bottom: number;
}

/** A full-screen UI layer: own node tree + own buttons; laid out on resize only. */
export abstract class Screen {
  readonly root: Node;
  readonly group = new ButtonGroup();

  constructor(name: string, parent: Node) {
    this.root = makeNode(name, parent);
    setShown(this.root, false);
  }

  abstract layout(f: Frame): void;

  show(): void {
    setShown(this.root, true);
  }

  hide(): void {
    this.group.cancel();
    setShown(this.root, false);
  }

  get visible(): boolean {
    return isShown(this.root);
  }
}

/** Makes a label shrink to fit `maxW` instead of overflowing (long translations). */
export function fit(l: Label, maxW: number): Label {
  l.overflow = Label.Overflow.SHRINK;
  l.enableWrapText = false;
  l.node.getComponent(UITransform)!.setContentSize(maxW, Math.round(l.fontSize * 1.35));
  return l;
}

/** Resting scale of nodes being popped (layout may have scaled them). */
const popBase = new WeakMap<Node, Vec3>();
const popping = new Set<Node>();

/**
 * Pop-in: from 'from' x the node's resting scale back to that scale, with an
 * overshoot. Keeps whatever scale the layout gave the node (phones scale
 * panels down; popping to 1 made them grow).
 */
export function popIn(n: Node, delay = 0, from = 0.6): void {
  // Mid-pop the current scale is not the resting one: reuse the stored base.
  let base = popping.has(n) ? popBase.get(n) : undefined;
  if (!base) {
    base = n.scale.clone();
    popBase.set(n, base);
  }
  Tween.stopAllByTarget(n);
  popping.add(n);
  n.setScale(base.x * from, base.y * from, base.z);
  tween(n)
    .delay(delay)
    .to(0.28, { scale: base.clone() }, { easing: 'backOut' })
    .call(() => popping.delete(n))
    .start();
}

/** Gentle endless pulse (call once). */
export function pulse(n: Node, amount = 0.05, period = 1.1): void {
  const a = new Vec3(1 + amount, 1 + amount, 1);
  const b = new Vec3(1, 1, 1);
  tween(n).repeatForever(tween(n).to(period / 2, { scale: a }, { easing: 'sineInOut' }).to(period / 2, { scale: b }, { easing: 'sineInOut' })).start();
}
