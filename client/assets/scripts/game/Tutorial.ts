import { Graphics, Label, Node } from 'cc';
import { t } from '../i18n/i18n';
import { In } from '../sim/input';
import { hex, makeGraphics, makeNode, setShown } from './draw';
import { Kit, Tones, block, caption, textButton } from './ui/kit';
import { popIn } from './ui/screen';
import { ButtonGroup, type UiButton } from './ui/widgets';

/**
 * First-run training match: a coach explains one control at a time (a
 * pulsing ring over the button and a short line), each step ends when the
 * player has really done it; then a short match against a gentle opponent.
 */

export type TutStep = 'move' | 'jump' | 'kick' | 'lob' | 'play';
export const TUT_STEPS: TutStep[] = ['move', 'jump', 'kick', 'lob', 'play'];

/** Where each step points (input bit of the button), none for the last. */
const TARGET: Record<TutStep, number[]> = { move: [In.LEFT, In.RIGHT], jump: [In.JUMP], kick: [In.KICK], lob: [In.LOB], play: [] };

export class Tutorial {
  readonly root: Node;
  readonly group = new ButtonGroup();
  step = 0;
  private readonly box: Node;
  private readonly line: Label;
  private readonly count: Label;
  private readonly rings: Graphics[] = [];
  private readonly skip: UiButton;
  private time = 0;
  private praise = 0;

  /** keyboard: PC play (no thumb buttons): no rings, the lines name the keys (tut.k.*). */
  constructor(parent: Node, onSkip: () => void, private readonly keyboard = false) {
    this.root = makeNode('Tutorial', parent);
    this.box = makeNode('Coach', this.root, 760, 120);
    block(makeGraphics('Bg', this.box), 760, 120, { top: hex('#3BA9FF'), mid: hex('#1F86E0'), low: hex('#0F4E94') }, 22, 6);
    const who = caption(this.box, t('tut.coach').toLocaleUpperCase(), 24, 300, Kit.amber);
    who.node.setPosition(-380 + 90, 38);
    this.count = caption(this.box, '', 24, 120, hex('#C9E8FF'));
    this.count.node.setPosition(380 - 60, 38);
    this.line = caption(this.box, '', 34, 720);
    this.line.node.setPosition(0, -12);
    for (let i = 0; i < 2; i++) {
      const g = makeGraphics('Ring', this.root);
      this.rings.push(g);
    }
    this.skip = textButton(this.group, this.root, t('tut.skip'), 150, 56, Tones.slate, onSkip);
  }

  get current(): TutStep {
    return TUT_STEPS[Math.min(this.step, TUT_STEPS.length - 1)];
  }

  /** Lays the coach under the scoreboard and the skip button top-right. */
  layout(top: number, right: number): void {
    this.box.setPosition(0, top - 190);
    this.skip.node.setPosition(right - 100, top - 56);
  }

  show(): void {
    this.step = 0;
    this.paint();
  }

  /** The current step was done: praise, then the next one. */
  next(): void {
    if (this.step >= TUT_STEPS.length - 1) return;
    this.step++;
    this.praise = 0.9;
    this.line.string = t('tut.great');
    this.count.string = '';
    for (const g of this.rings) g.clear();
    popIn(this.box, 0, 0.85);
  }

  /** Pulses the rings over the target buttons; `pos` gives a button's place. */
  update(dt: number, pos: (bit: number) => { x: number; y: number; w: number; h: number } | null): void {
    this.time += dt;
    if (this.praise > 0) {
      this.praise -= dt;
      if (this.praise <= 0) this.paint();
      return;
    }
    const targets = this.keyboard ? [] : TARGET[this.current];
    const k = 1 + 0.12 * Math.sin(this.time * 7);
    this.rings.forEach((g, i) => {
      g.clear();
      const p = targets[i] !== undefined ? pos(targets[i]) : null;
      if (!p) return;
      g.lineWidth = 8;
      g.strokeColor = hex('#FFD23F');
      g.roundRect(p.x - (p.w / 2 + 14) * k, p.y - (p.h / 2 + 14) * k, (p.w + 28) * k, (p.h + 28) * k, (p.h / 2 + 14) * k);
      g.stroke();
    });
    // The last line goes away after a while: the match is on.
    if (this.current === 'play' && this.time > 4) setShown(this.box, false);
  }

  hide(): void {
    setShown(this.root, false);
  }

  private paint(): void {
    this.time = 0;
    setShown(this.box, true);
    const key = this.keyboard && this.current !== 'play' ? `tut.k.${this.current}` : `tut.${this.current}`;
    this.line.string = t(key);
    this.count.string = this.step < TUT_STEPS.length - 1 ? `${this.step + 1}/${TUT_STEPS.length - 1}` : '';
    popIn(this.box, 0, 0.85);
  }
}
