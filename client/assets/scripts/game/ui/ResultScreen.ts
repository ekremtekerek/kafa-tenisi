import { Graphics, Label, Node, Vec3, tween } from 'cc';
import { t } from '../../i18n/i18n';
import { Looks, makeHead } from '../character';
import { hex, makeGraphics, makeNode, setShown } from '../draw';
import type { Reward } from '../profile';
import { type Frame, Screen, fit, popIn } from './screen';
import { Styles, Theme } from './theme';
import { button, chunkyBox, iconCoin, iconTrophy, text } from './widgets';

export interface ResultInfo {
  won: boolean;
  /** Title override (e.g. "Opponent left. You win!"). */
  title?: string;
  scoreA: number;
  scoreB: number;
  lookA: number;
  lookB: number;
  reward: Reward | null;
}

/** End of match: ribbon, final score, counted-up rewards, rematch / continue. */
export class ResultScreen extends Screen {
  private readonly dim: Graphics;
  private readonly ribbon: Node;
  private readonly ribbonBg: Graphics;
  private readonly title: Label;
  private readonly scoreRow: Node;
  private readonly score: Label;
  private readonly headA: Node;
  private readonly headB: Node;
  private readonly rewards: Node;
  private readonly coinVal: Label;
  private readonly trophyVal: Label;
  private readonly levelUp: Label;
  private readonly buttons: Node;
  private countFrom = { coins: 0, trophies: 0 };
  private countTo = { coins: 0, trophies: 0 };
  private countT = 1;

  constructor(parent: Node, onRematch: () => void, onContinue: () => void) {
    super('Result', parent);
    this.dim = makeGraphics('Dim', this.root);

    this.ribbon = makeNode('Ribbon', this.root, 620, 120);
    this.ribbonBg = makeGraphics('Bg', this.ribbon);
    this.title = fit(text('Title', this.ribbon, '', 70), 560);

    this.scoreRow = makeNode('ScoreRow', this.root);
    this.headA = makeNode('HeadA', this.scoreRow);
    this.headA.setPosition(-170, 0);
    this.headB = makeNode('HeadB', this.scoreRow);
    this.headB.setPosition(170, 0);
    this.score = text('Score', this.scoreRow, '0 - 0', 80);

    this.rewards = makeNode('Rewards', this.root, 520, 120);
    chunkyBox(makeGraphics('Box', this.rewards), 520, 110, Theme.panel, Theme.inkSoft, 22, 6);
    const head = fit(text('Head', this.rewards, t('reward.title'), 26, hex('#C9D1F0')), 480);
    head.node.setPosition(0, 34);
    const ci = makeGraphics('Coin', this.rewards);
    ci.node.setPosition(-170, -14);
    iconCoin(ci, 20);
    this.coinVal = text('Coins', this.rewards, '+0', 40, Theme.gold);
    this.coinVal.node.setPosition(-90, -14);
    const ti = makeGraphics('Trophy', this.rewards);
    ti.node.setPosition(70, -14);
    iconTrophy(ti, 20);
    this.trophyVal = text('Trophies', this.rewards, '+0', 40, Theme.trophy);
    this.trophyVal.node.setPosition(150, -14);
    this.levelUp = fit(text('LevelUp', this.root, t('reward.levelUp'), 34, Theme.gem), 500);

    this.buttons = makeNode('Buttons', this.root);
    const re = button(this.group, this.buttons, t('btn.rematch'), 280, 92, Styles.blue, onRematch, 34);
    re.node.setPosition(-160, 0);
    fit(re.label, 250);
    const co = button(this.group, this.buttons, t('btn.continue'), 280, 92, Styles.play, onContinue, 34);
    co.node.setPosition(160, 0);
    fit(co.label, 250);
  }

  open(r: ResultInfo): void {
    this.title.string = r.title ?? (r.won ? t('result.win') : t('result.lose'));
    this.paintRibbon(r.won);
    this.score.string = `${r.scoreA} - ${r.scoreB}`;
    this.headA.removeAllChildren();
    makeHead(this.headA, Looks[r.lookA % Looks.length], 1);
    this.headB.removeAllChildren();
    makeHead(this.headB, Looks[r.lookB % Looks.length], -1);
    this.headA.setScale(1.3, 1.3);
    this.headB.setScale(1.3, 1.3);

    const rw = r.reward;
    const show = !!rw && (rw.coins !== 0 || rw.trophies !== 0);
    setShown(this.rewards, show);
    setShown(this.levelUp.node, !!rw?.levelUp);
    this.countFrom = { coins: 0, trophies: 0 };
    this.countTo = { coins: rw?.coins ?? 0, trophies: rw?.trophies ?? 0 };
    this.countT = 0;
    setShown(this.trophyVal.node.parent!.getChildByName('Trophy')!, (rw?.trophies ?? 0) !== 0);
    setShown(this.trophyVal.node, (rw?.trophies ?? 0) !== 0);

    this.show();
    // Ribbon drops in, the rest pops.
    const rb = this.ribbon;
    const y = rb.position.y;
    rb.setPosition(0, y + 220);
    tween(rb).to(0.35, { position: new Vec3(0, y, 0) }, { easing: 'backOut' }).start();
    popIn(this.scoreRow, 0.15, 0.6);
    if (show) popIn(this.rewards, 0.3, 0.7);
    if (rw?.levelUp) popIn(this.levelUp.node, 0.6, 0.3);
    popIn(this.buttons, 0.4, 0.8);
  }

  private paintRibbon(won: boolean): void {
    const g = this.ribbonBg;
    const face = won ? Theme.play : Theme.red;
    const dark = won ? Theme.playDark : Theme.redDark;
    g.clear();
    // Tails.
    g.fillColor = Theme.ink;
    g.moveTo(-360, -40);
    g.lineTo(-280, -40);
    g.lineTo(-280, 30);
    g.lineTo(-360, 30);
    g.lineTo(-330, -5);
    g.close();
    g.moveTo(360, -40);
    g.lineTo(280, -40);
    g.lineTo(280, 30);
    g.lineTo(360, 30);
    g.lineTo(330, -5);
    g.close();
    g.fill();
    g.fillColor = dark;
    g.rect(-352, -34, 80, 58);
    g.rect(272, -34, 80, 58);
    g.fill();
    chunkyBox(g, 580, 100, face, dark, 18, 8);
  }

  update(dt: number): void {
    if (this.countT >= 1) return;
    this.countT = Math.min(1, this.countT + dt / 0.9);
    const k = 1 - Math.pow(1 - this.countT, 3);
    const c = Math.round(this.countFrom.coins + (this.countTo.coins - this.countFrom.coins) * k);
    const tr = Math.round(this.countFrom.trophies + (this.countTo.trophies - this.countFrom.trophies) * k);
    this.coinVal.string = `${c >= 0 ? '+' : ''}${c}`;
    this.trophyVal.string = `${tr >= 0 ? '+' : ''}${tr}`;
  }

  layout(f: Frame): void {
    const { w, h } = f;
    this.dim.clear();
    this.dim.fillColor = hex('#0B132B');
    this.dim.rect(-w / 2, -h / 2, w, h);
    this.dim.fill();
    this.dim.fillColor = hex('#1B2A6B');
    this.dim.circle(0, 40, h * 0.55);
    this.dim.fill();
    this.ribbon.setPosition(0, f.top - 110);
    this.scoreRow.setPosition(0, 70);
    this.rewards.setPosition(0, -70);
    this.levelUp.node.setPosition(0, -150);
    this.buttons.setPosition(0, f.bottom + 70);
  }
}
