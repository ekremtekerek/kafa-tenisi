import { Graphics, Label, Node, Vec3, tween } from 'cc';
import { t } from '../../i18n/i18n';
import type { PlayerCard } from '../../net/protocol';
import { ROSTER } from '../../sim/roster';
import { type CharacterNodes, Looks, makeCharacter, makeHead } from '../character';
import { hex, icon, makeGraphics, makeNode, setShown } from '../draw';
import { type Frame, Screen, popIn } from './screen';
import { Kit, Tones, caption, textButton } from './kit';
import type { UiButton } from './widgets';

/** Rough wait shown while searching (genre habit: an estimate, not a promise). */
const ETA_S = 12;

interface Side {
  root: Node;
  stage: Node;
  name: Label;
  level: Label;
  trophies: Label;
  dots: Graphics;
}

/**
 * Matchmaking + VS (genre layout): split screen, you on the purple half,
 * the opponent slot on the green half spinning through faces until a match is
 * found, VS badge in the middle, level / trophies / last-5 form under each.
 */
export class SearchScreen extends Screen {
  private readonly bg: Graphics;
  private readonly me: Side;
  private readonly opp: Side;
  private readonly vs: Label;
  private readonly title: Label;
  private readonly eta: Label;
  private readonly cancel: UiButton;
  private readonly spinner: Node;
  private meChar: CharacterNodes | null = null;
  private meLook = -1;
  private oppChar: CharacterNodes | null = null;
  private elapsed = 0;
  private spinT = 0;
  private spinLook = 0;
  private searching = false;
  private shownSecs = -1;

  constructor(parent: Node, onCancel: () => void) {
    super('Search', parent);
    this.bg = makeGraphics('Backdrop', this.root);
    this.me = this.side('Me');
    this.opp = this.side('Opp');
    this.spinner = makeNode('Spinner', this.opp.stage);
    this.spinner.setPosition(0, 130);
    this.spinner.setScale(2.4, 2.4);

    this.vs = caption(this.root, 'VS', 150, 300, Kit.amber);
    this.title = caption(this.root, '', 46, 900);
    this.eta = caption(this.root, '', 28, 700, hex('#D8E2FF'));
    this.cancel = textButton(this.group, this.root, t('btn.cancel'), 280, 80, Tones.slate, onCancel);
  }

  private side(name: string): Side {
    const root = makeNode(name, this.root);
    const stage = makeNode('Stage', root);
    const plate = makeNode('Plate', root);
    plate.setPosition(0, -40);
    const g = makeGraphics('Bg', plate);
    g.fillColor = Kit.outline;
    g.roundRect(-210, -58, 420, 116, 18);
    g.fill();
    g.fillColor = hex('#000000', 120);
    g.roundRect(-204, -52, 408, 104, 14);
    g.fill();
    const star = icon('star', plate, 84);
    star.setPosition(-160, 14);
    const level = caption(star, '1', 30, 50);
    level.node.setPosition(0, -2);
    const nm = caption(plate, '', 34, 290);
    nm.node.setPosition(30, 22);
    const tr = makeNode('Trophies', plate);
    tr.setPosition(-60, -26);
    icon('trophy', tr, 44);
    const trophies = caption(tr, '0', 26, 120, hex('#FFFFFF'));
    trophies.node.setPosition(70, 0);
    const dots = makeGraphics('Form', plate);
    dots.node.setPosition(110, -26);
    return { root, stage, name: nm, level, trophies, dots };
  }

  private fill(s: Side, c: PlayerCard | null): void {
    s.name.string = c ? c.name : '???';
    s.level.string = c ? String(c.lvl) : '?';
    s.trophies.string = c ? String(c.trophies) : '-';
    const form = (c?.form ?? '').padStart(5, '-');
    const g = s.dots;
    g.clear();
    for (let i = 0; i < 5; i++) {
      const ch = form[i];
      g.fillColor = Kit.outline;
      g.circle(-48 + i * 24, 0, 11);
      g.fill();
      g.fillColor = ch === 'W' ? hex('#5BE33A') : ch === 'L' ? hex('#FF4D5A') : hex('#5A6170');
      g.circle(-48 + i * 24, 0, 8);
      g.fill();
    }
  }

  /** Starts the "searching" state for the local player. */
  begin(me: PlayerCard): void {
    this.fill(this.me, me);
    this.fill(this.opp, null);
    if (!this.meChar || this.meLook !== me.look) {
      this.meChar?.root.destroy();
      this.meChar = makeCharacter(this.me.stage, Looks[me.look % Looks.length], 1, 'MeChar');
      this.meChar.root.setScale(2.2, 2.2);
      this.meChar.root.setPosition(0, 30);
      this.meLook = me.look;
    }
    this.oppChar?.root.destroy();
    this.oppChar = null;
    setShown(this.spinner, true);
    this.title.string = t('search.title');
    this.elapsed = 0;
    this.shownSecs = -1;
    this.searching = true;
    setShown(this.cancel.node, true);
    setShown(this.eta.node, true);
    this.show();
    popIn(this.me.root, 0, 0.8);
    popIn(this.opp.root, 0.08, 0.8);
    popIn(this.vs.node, 0.15, 0.4);
  }

  setStatus(s: string): void {
    this.title.string = s;
  }

  /** Opponent found: reveal their character with a punch on the VS badge. */
  found(opp: PlayerCard): void {
    this.searching = false;
    setShown(this.cancel.node, false);
    setShown(this.eta.node, false);
    setShown(this.spinner, false);
    this.oppChar = makeCharacter(this.opp.stage, Looks[opp.look % Looks.length], -1, 'OppChar');
    this.oppChar.root.setScale(2.2, 2.2);
    this.oppChar.root.setPosition(0, 30);
    this.fill(this.opp, opp);
    this.title.string = t('vs.loading');
    popIn(this.opp.stage, 0, 0.6);
    const v = this.vs.node;
    tween(v)
      .to(0.15, { scale: new Vec3(1.6, 1.6, 1) }, { easing: 'quadOut' })
      .to(0.3, { scale: new Vec3(1, 1, 1) }, { easing: 'backOut' })
      .start();
  }

  update(dt: number): void {
    if (!this.searching) return;
    this.elapsed += dt;
    // Slot-machine opponent: a different face every ~0.12 s.
    this.spinT -= dt;
    if (this.spinT <= 0) {
      this.spinT = 0.12;
      this.spinLook = (this.spinLook + 1 + ((Math.random() * (ROSTER.length - 1)) | 0)) % ROSTER.length;
      this.spinner.removeAllChildren();
      makeHead(this.spinner, Looks[this.spinLook], -1);
    }
    const s = Math.floor(this.elapsed);
    if (s !== this.shownSecs) {
      this.shownSecs = s;
      this.eta.string = t('search.eta', { s: ETA_S }) + `  ·  ${Math.floor(s / 60)}:${s % 60 < 10 ? '0' : ''}${s % 60}`;
    }
  }

  layout(f: Frame): void {
    const { w, h } = f;
    const g = this.bg;
    g.clear();
    // Purple (you) | green (opponent), split by a slanted seam.
    g.fillColor = hex('#6A1FB8');
    g.rect(-w / 2, -h / 2, w, h);
    g.fill();
    g.fillColor = hex('#8A3BE0');
    g.rect(-w / 2, -h / 2 + h * 0.45, w, h * 0.55);
    g.fill();
    g.fillColor = hex('#0E9F6E');
    g.moveTo(w / 2, -h / 2);
    g.lineTo(-30, -h / 2);
    g.lineTo(70, h / 2);
    g.lineTo(w / 2, h / 2);
    g.close();
    g.fill();
    g.fillColor = hex('#22C47F');
    g.moveTo(w / 2, -h / 2 + h * 0.45);
    g.lineTo(5, -h / 2 + h * 0.45);
    g.lineTo(70, h / 2);
    g.lineTo(w / 2, h / 2);
    g.close();
    g.fill();
    // Speed streaks.
    g.fillColor = hex('#FFFFFF', 26);
    for (let i = 0; i < 9; i++) {
      const y = -h / 2 + ((i * 137) % h);
      g.rect(-w / 2, y, w, 6 + (i % 3) * 4);
    }
    g.fill();
    g.fillColor = Kit.outline;
    g.moveTo(-34, -h / 2);
    g.lineTo(-22, -h / 2);
    g.lineTo(78, h / 2);
    g.lineTo(66, h / 2);
    g.close();
    g.fill();

    const k = Math.min(1, (f.top - f.bottom) / 900, (f.right - f.left) / 1900);
    const gap = Math.min(w * 0.27, 520);
    for (const [s, x] of [
      [this.me, -gap],
      [this.opp, gap],
    ] as const) {
      s.root.setScale(k, k);
      s.root.setPosition(x, f.bottom + 300 * k);
    }
    this.vs.node.setScale(k, k);
    this.vs.node.setPosition(20, 40 * k);
    this.title.node.setScale(k, k);
    this.title.node.setPosition(0, f.top - 60 * k);
    this.eta.node.setScale(k, k);
    this.eta.node.setPosition(0, f.top - 112 * k);
    this.cancel.node.setScale(k, k);
    this.cancel.node.setPosition(20, f.bottom + 70 * k);
  }
}
