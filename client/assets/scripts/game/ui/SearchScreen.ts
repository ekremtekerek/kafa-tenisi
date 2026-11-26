import { Graphics, Label, Node, Vec3, tween } from 'cc';
import { t } from '../../i18n/i18n';
import type { PlayerCard } from '../../net/protocol';
import { Looks, makeCharacter } from '../character';
import { hex, makeGraphics, makeNode, setShown } from '../draw';
import { type Frame, Screen, fit, popIn } from './screen';
import { Styles, Theme } from './theme';
import { button, chunkyBox, iconTrophy, text } from './widgets';

const CARD_W = 340;
const CARD_H = 420;

/** Matchmaking + VS intro: you on the left, the opponent (or "?") on the right. */
export class SearchScreen extends Screen {
  private readonly bg: Graphics;
  private readonly left: Node;
  private readonly right: Node;
  private readonly vs: Label;
  private readonly status: Label;
  private readonly timer: Label;
  private readonly meName: Label;
  private readonly meTrophies: Label;
  private readonly oppName: Label;
  private readonly oppTrophies: Label;
  private readonly question: Node;
  private oppChar: Node | null = null;
  private readonly cancel: Node;
  private elapsed = 0;
  private searching = false;
  private shownSecs = -1;

  constructor(parent: Node, onCancel: () => void) {
    super('Search', parent);
    this.bg = makeGraphics('Backdrop', this.root);
    this.left = this.card('Me', Theme.playerA);
    this.right = this.card('Opponent', Theme.playerB);
    [this.meName, this.meTrophies] = this.cardTexts(this.left);
    [this.oppName, this.oppTrophies] = this.cardTexts(this.right);

    this.question = makeNode('Question', this.right);
    const q = makeGraphics('Ring', this.question);
    q.fillColor = Theme.ink;
    q.circle(0, 0, 74);
    q.fill();
    q.fillColor = hex('#3A4A9A');
    q.circle(0, 0, 66);
    q.fill();
    text('Q', this.question, '?', 96, Theme.white);
    this.question.setPosition(0, 40);

    this.vs = text('VS', this.root, 'VS', 120, Theme.yellow);
    this.status = fit(text('Status', this.root, '', 36), 700);
    this.timer = text('Timer', this.root, '', 30, hex('#C9D1F0'));
    const c = button(this.group, this.root, t('btn.cancel'), 300, 84, Styles.red, onCancel, 34);
    fit(c.label, 270);
    this.cancel = c.node;
  }

  private card(name: string, color: typeof Theme.playerA): Node {
    const n = makeNode(name, this.root, CARD_W, CARD_H);
    chunkyBox(makeGraphics('Box', n), CARD_W, CARD_H, Theme.panel, Theme.inkSoft);
    const band = makeGraphics('Band', n);
    band.fillColor = color;
    band.roundRect(-CARD_W / 2 + 10, CARD_H / 2 - 70, CARD_W - 20, 58, 16);
    band.fill();
    return n;
  }

  private cardTexts(card: Node): [Label, Label] {
    const name = fit(text('Name', card, '', 32), CARD_W - 40);
    name.node.setPosition(0, CARD_H / 2 - 41);
    const tr = makeNode('Trophies', card);
    tr.setPosition(0, -CARD_H / 2 + 50);
    const ic = makeGraphics('Icon', tr);
    ic.node.setPosition(-44, 0);
    iconTrophy(ic, 16);
    const v = text('Value', tr, '0', 32, Theme.trophy);
    v.node.setPosition(16, 0);
    return [name, v];
  }

  /** Starts the "searching" state for the local player. */
  begin(me: PlayerCard): void {
    this.meName.string = me.name;
    this.meTrophies.string = String(me.trophies);
    this.ensureMe(me.look);
    this.oppName.string = '???';
    this.oppTrophies.string = '-';
    if (this.oppChar) {
      this.oppChar.destroy();
      this.oppChar = null;
    }
    setShown(this.question, true);
    this.status.string = t('online.connecting');
    this.elapsed = 0;
    this.shownSecs = -1;
    this.searching = true;
    setShown(this.cancel, true);
    this.show();
    popIn(this.left, 0, 0.8);
    popIn(this.right, 0.08, 0.8);
    popIn(this.vs.node, 0.15, 0.4);
  }

  private meChar: Node | null = null;
  private meLook = -1;

  private ensureMe(look: number): void {
    if (this.meChar && this.meLook === look) return;
    this.meChar?.destroy();
    const c = makeCharacter(this.left, Looks[look % Looks.length], 1, 'MeChar');
    c.root.setScale(1.4, 1.4);
    c.root.setPosition(0, -125);
    this.meChar = c.root;
    this.meLook = look;
  }

  setStatus(s: string): void {
    this.status.string = s;
  }

  /** Opponent found: reveal the card with a little punch. */
  found(opp: PlayerCard): void {
    this.searching = false;
    setShown(this.cancel, false);
    setShown(this.question, false);
    const c = makeCharacter(this.right, Looks[opp.look % Looks.length], -1, 'OppChar');
    c.root.setScale(1.4, 1.4);
    c.root.setPosition(0, -125);
    this.oppChar = c.root;
    this.oppName.string = opp.name;
    this.oppTrophies.string = String(opp.trophies);
    this.status.string = t('vs.found');
    this.timer.string = '';
    popIn(this.right, 0, 0.7);
    const v = this.vs.node;
    tween(v)
      .to(0.15, { scale: new Vec3(1.5, 1.5, 1) }, { easing: 'quadOut' })
      .to(0.25, { scale: new Vec3(1, 1, 1) }, { easing: 'backOut' })
      .start();
  }

  update(dt: number): void {
    if (!this.searching) return;
    this.elapsed += dt;
    this.question.angle = Math.sin(this.elapsed * 3) * 10;
    const s = Math.floor(this.elapsed);
    if (s !== this.shownSecs) {
      this.shownSecs = s;
      this.timer.string = `${Math.floor(s / 60)}:${s % 60 < 10 ? '0' : ''}${s % 60}`;
    }
  }

  layout(f: Frame): void {
    const { w, h } = f;
    this.bg.clear();
    this.bg.fillColor = hex('#1B2A6B');
    this.bg.rect(-w / 2, -h / 2, w, h);
    this.bg.fill();
    // Split diagonal: our colour left, theirs right.
    this.bg.fillColor = hex('#7A2E3B');
    this.bg.moveTo(-w / 2, -h / 2);
    this.bg.lineTo(-60, -h / 2);
    this.bg.lineTo(60, h / 2);
    this.bg.lineTo(-w / 2, h / 2);
    this.bg.close();
    this.bg.fill();
    this.bg.fillColor = hex('#1D5F66');
    this.bg.moveTo(w / 2, -h / 2);
    this.bg.lineTo(-40, -h / 2);
    this.bg.lineTo(80, h / 2);
    this.bg.lineTo(w / 2, h / 2);
    this.bg.close();
    this.bg.fill();

    const gap = Math.min(w * 0.27, 360);
    this.left.setPosition(-gap, 30);
    this.right.setPosition(gap, 30);
    this.vs.node.setPosition(0, 50);
    this.status.node.setPosition(0, f.bottom + 150);
    this.timer.node.setPosition(0, f.bottom + 112);
    this.cancel.setPosition(0, f.bottom + 56);
  }
}
