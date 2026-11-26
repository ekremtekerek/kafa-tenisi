import { Label, Node } from 'cc';
import { Looks, makeHead } from '../character';
import { makeGraphics, makeNode } from '../draw';
import { fit } from './screen';
import { Theme } from './theme';
import { chunkyBox, text } from './widgets';

const W = 640;
const H = 92;

/**
 * Match scoreboard: [head name | score]  timer  [score | name head].
 * Labels are only written when a value changes (see GameRoot caches).
 */
export class Scoreboard {
  readonly root: Node;
  readonly scoreA: Label;
  readonly scoreB: Label;
  readonly timer: Label;
  readonly nameA: Label;
  readonly nameB: Label;
  private readonly headA: Node;
  private readonly headB: Node;
  private lookA = -1;
  private lookB = -1;

  constructor(parent: Node) {
    this.root = makeNode('Scoreboard', parent, W, H);
    chunkyBox(makeGraphics('Box', this.root), W, H, Theme.panel, Theme.inkSoft, 24, 6);
    // Team colour score boxes.
    const boxes = makeGraphics('ScoreBoxes', this.root);
    for (const [x, c] of [
      [-118, Theme.playerA],
      [118, Theme.playerB],
    ] as const) {
      boxes.fillColor = Theme.ink;
      boxes.roundRect(x - 44, -36, 88, 72, 16);
      boxes.fill();
      boxes.fillColor = c;
      boxes.roundRect(x - 40, -32, 80, 64, 14);
      boxes.fill();
    }
    this.scoreA = text('ScoreA', this.root, '0', 52);
    this.scoreA.node.setPosition(-118, 0);
    this.scoreB = text('ScoreB', this.root, '0', 52);
    this.scoreB.node.setPosition(118, 0);
    this.scoreA.cacheMode = Label.CacheMode.CHAR;
    this.scoreB.cacheMode = Label.CacheMode.CHAR;
    this.timer = text('Timer', this.root, '2:00', 36, Theme.yellow);
    this.timer.cacheMode = Label.CacheMode.CHAR;
    this.nameA = fit(text('NameA', this.root, '', 24), 140);
    this.nameA.node.setPosition(-232, -20);
    this.nameB = fit(text('NameB', this.root, '', 24), 140);
    this.nameB.node.setPosition(232, -20);
    this.headA = makeNode('HeadA', this.root);
    this.headA.setPosition(-232, 22);
    this.headB = makeNode('HeadB', this.root);
    this.headB.setPosition(232, 22);
  }

  setPlayers(nameA: string, lookA: number, nameB: string, lookB: number): void {
    this.nameA.string = nameA;
    this.nameB.string = nameB;
    if (lookA !== this.lookA) {
      this.headA.removeAllChildren();
      makeHead(this.headA, Looks[lookA % Looks.length], 1);
      this.headA.setScale(0.5, 0.5);
      this.lookA = lookA;
    }
    if (lookB !== this.lookB) {
      this.headB.removeAllChildren();
      makeHead(this.headB, Looks[lookB % Looks.length], -1);
      this.headB.setScale(0.5, 0.5);
      this.lookB = lookB;
    }
  }
}
