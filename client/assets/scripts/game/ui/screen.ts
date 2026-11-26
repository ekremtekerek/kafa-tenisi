import { Label, Node, UITransform, Vec3, tween } from 'cc';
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

/** Pop-in: scale from `from` to 1 with an overshoot. */
export function popIn(n: Node, delay = 0, from = 0.6): void {
  n.setScale(from, from, 1);
  tween(n).delay(delay).to(0.28, { scale: new Vec3(1, 1, 1) }, { easing: 'backOut' }).start();
}

/** Gentle endless pulse (call once). */
export function pulse(n: Node, amount = 0.05, period = 1.1): void {
  const a = new Vec3(1 + amount, 1 + amount, 1);
  const b = new Vec3(1, 1, 1);
  tween(n).repeatForever(tween(n).to(period / 2, { scale: a }, { easing: 'sineInOut' }).to(period / 2, { scale: b }, { easing: 'sineInOut' })).start();
}
