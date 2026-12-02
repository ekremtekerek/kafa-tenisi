import { Graphics, Label, Node, Vec3, tween } from 'cc';
import { t } from '../../i18n/i18n';
import { Looks, makeHead } from '../character';
import { type IconName, hex, icon, makeGraphics, makeNode, setShown } from '../draw';
import type { Reward } from '../profile';
import { type Frame, Screen, popIn } from './screen';
import { Kit, Tones, block, caption, ctaButton, textButton } from './kit';
import type { UiButton } from './widgets';

export interface ResultInfo {
  won: boolean;
  /** Title override (e.g. "Opponent left. You win!"). */
  title?: string;
  scoreA: number;
  scoreB: number;
  lookA: number;
  lookB: number;
  nameA: string;
  nameB: string;
  /** The other player's real nickname (online): enables the report / block button. */
  reportName?: string;
  reward: Reward | null;
  /** Win-streak line, e.g. "Streak 2/5: +80" (empty = none). */
  streak?: string;
  /** Cards earned for playing, e.g. "Deniz +2 · Glasses +1". */
  cards?: string;
}

export interface ResultActions {
  home(): void;
  rematch(): void;
  play(): void;
  /** Rewarded ad; resolves true when the reward was granted. */
  watchAd(kind: 'double' | 'recover'): Promise<boolean>;
  /** Report / block window for the other player (App Store rule 1.2). */
  moderate?(name: string): void;
}

const PW = 860;
const PH = 600;

interface Row {
  node: Node;
  value: Label;
}

/**
 * End of match (genre layout): result title, the two players with the score
 * between them, reward rows counting up, rewarded-ad offers (double the coins
 * after a win, win back the trophies after a loss), Home / Rematch / Play.
 */
export class ResultScreen extends Screen {
  private readonly dim: Graphics;
  private readonly panel: Node;
  private readonly title: Label;
  private readonly score: Label;
  private readonly avatars: Node[] = [];
  private readonly names: Label[] = [];
  private readonly rows: Record<'coins' | 'trophies' | 'xp', Row>;
  private readonly doubleBtn: UiButton;
  private readonly recoverBtn: UiButton;
  private readonly recoverText: Label;
  private readonly levelUp: Label;
  private readonly streakLine: Label;
  private readonly bottom: UiButton[];
  private reward: Reward | null = null;
  private shown = { coins: 0, trophies: 0, xp: 0 };
  private target = { coins: 0, trophies: 0, xp: 0 };
  private countT = 1;
  private reportName = '';
  private modBtn!: UiButton;

  constructor(parent: Node, private readonly actions: ResultActions) {
    super('Result', parent);
    this.dim = makeGraphics('Dim', this.root);
    this.panel = makeNode('Panel', this.root, PW, PH);
    const g = makeGraphics('Bg', this.panel);
    block(g, PW, PH, { top: hex('#2E8C8F'), mid: hex('#1F6E72'), low: hex('#124547') }, 26, 8);
    g.fillColor = hex('#FFFFFF', 18);
    g.roundRect(-PW / 2 + 30, 30, PW - 60, 170, 20);
    g.fill();

    this.title = caption(this.panel, '', 72, 700);
    this.title.node.setPosition(0, PH / 2 - 62);
    this.score = caption(this.panel, '0 - 0', 110, 300);
    this.score.node.setPosition(0, 120);

    for (const side of [-1, 1]) {
      const a = makeNode('Avatar', this.panel);
      a.setPosition(side * 290, 120);
      const ring = makeGraphics('Ring', a);
      ring.fillColor = Kit.outline;
      ring.circle(0, 0, 96);
      ring.fill();
      ring.fillColor = side < 0 ? hex('#E8505B') : hex('#9BE22E');
      ring.circle(0, 0, 90);
      ring.fill();
      ring.fillColor = hex('#14353A');
      ring.circle(0, 0, 76);
      ring.fill();
      this.avatars.push(makeNode('Head', a));
      const n = caption(this.panel, '', 30, 250);
      n.node.setPosition(side * 290, 0);
      this.names.push(n);
    }

    this.modBtn = textButton(this.group, this.panel, '⚑', 64, 56, Tones.slate, () => this.reportName && this.actions.moderate?.(this.reportName));
    this.modBtn.node.setPosition(PW / 2 - 56, PH / 2 - 56);

    const row = (iconName: IconName, y: number, color: typeof Kit.coin): Row => {
      const node = makeNode('Row_' + iconName, this.panel, 300, 60);
      node.setPosition(0, y);
      const bg = makeGraphics('Bg', node);
      bg.fillColor = hex('#0E2E31', 200);
      bg.roundRect(-150, -26, 300, 52, 14);
      bg.fill();
      icon(iconName, node, 70).setPosition(-130, 2);
      const value = caption(node, '', 38, 200, color);
      value.node.setPosition(20, 0);
      return { node, value };
    };
    this.rows = {
      coins: row('coin', -50, Kit.coin),
      trophies: row('trophy', -112, hex('#FFFFFF')),
      xp: row('star', -174, hex('#D7B8FF')),
    };

    // Rewarded-ad offers: blue = watch an ad.
    this.doubleBtn = textButton(this.group, this.panel, '', 140, 58, Tones.ad, () => void this.ad('double'));
    this.doubleBtn.node.setPosition(200, -50);
    adGlyph(this.doubleBtn, '2x');
    // Beside the trophy row (it used to cover the score and the names).
    this.recoverBtn = textButton(this.group, this.panel, '', 300, 62, Tones.ad, () => void this.ad('recover'));
    this.recoverBtn.node.setPosition(270, -112);
    this.recoverText = adGlyph(this.recoverBtn, '');

    this.levelUp = caption(this.panel, t('reward.levelUp'), 34, 500, Kit.gem);
    this.levelUp.node.setPosition(0, -228);
    this.streakLine = caption(this.panel, '', 30, 600, Kit.amber);
    this.streakLine.node.setPosition(0, -262);

    // Bottom: home, rematch, play.
    const home = textButton(this.group, this.root, '', 110, 96, Tones.amber, () => this.actions.home());
    drawHouse(makeGraphics('House', home.face));
    const re = textButton(this.group, this.root, '', 110, 96, Tones.amber, () => this.actions.rematch());
    drawRetry(makeGraphics('Retry', re.face));
    const play = ctaButton(this.group, this.root, 'play', t('tab.play'), 300, 96, () => this.actions.play());
    this.bottom = [home, re, play];
  }

  private async ad(kind: 'double' | 'recover'): Promise<void> {
    const btn = kind === 'double' ? this.doubleBtn : this.recoverBtn;
    btn.enabled = false;
    const ok = await this.actions.watchAd(kind);
    if (!ok) {
      btn.enabled = true;
      return;
    }
    setShown(btn.node, false);
    const r = this.reward;
    if (!r) return;
    // Count the rows again to the new totals.
    this.shown = { ...this.target };
    if (kind === 'double') this.target.coins += Math.max(0, r.coins);
    else this.target.trophies = 0;
    this.countT = 0;
  }

  open(r: ResultInfo): void {
    this.reward = r.reward;
    this.title.string = r.title ?? (r.won ? t('msg.youWin') : t('msg.youLose'));
    this.title.color = r.won ? hex('#B8F55A') : hex('#FF5A5F');
    this.score.string = `${r.scoreA} - ${r.scoreB}`;
    [r.lookA, r.lookB].forEach((look, i) => {
      const a = this.avatars[i];
      a.removeAllChildren();
      makeHead(a, Looks[look % Looks.length], i === 0 ? 1 : -1);
      a.setScale(1.35, 1.35);
    });
    this.names[0].string = r.nameA;
    this.names[1].string = r.nameB;
    this.reportName = r.reportName ?? '';
    setShown(this.modBtn.node, !!this.reportName && !!this.actions.moderate);

    const rw = r.reward;
    // Visible rows stack without gaps (no trophies offline).
    let rowY = -50;
    for (const k of ['coins', 'trophies', 'xp'] as const) {
      const on = !!rw && (k !== 'trophies' || rw.trophies !== 0);
      setShown(this.rows[k].node, on);
      if (on) {
        // Rows a little left: their ad buttons sit on the right.
        this.rows[k].node.setPosition(-70, rowY);
        if (k === 'trophies') this.recoverBtn.node.setPosition(270, rowY);
        rowY -= 62;
      }
    }
    setShown(this.levelUp.node, !!rw?.levelUp);
    this.streakLine.string = [r.streak, r.cards].filter((x) => !!x).join('   ·   ');
    this.shown = { coins: 0, trophies: 0, xp: 0 };
    this.target = { coins: rw?.coins ?? 0, trophies: rw?.trophies ?? 0, xp: rw?.xp ?? 0 };
    this.countT = 0;

    // Offers: double coins after a win, win back lost trophies after a loss.
    const canDouble = !!rw && r.won && rw.coins > 0;
    const canRecover = !!rw && !r.won && rw.trophies < 0;
    setShown(this.doubleBtn.node, canDouble);
    this.doubleBtn.enabled = canDouble;
    setShown(this.recoverBtn.node, canRecover);
    this.recoverBtn.enabled = canRecover;
    if (canRecover && rw) this.recoverText.string = `${t('ad.recover')} +${-rw.trophies}`;

    this.show();
    const p = this.panel;
    const y = p.position.y;
    p.setPosition(0, y + 260);
    tween(p).to(0.38, { position: new Vec3(0, y, 0) }, { easing: 'backOut' }).start();
    this.bottom.forEach((b, i) => popIn(b.face, 0.3 + i * 0.06, 0.6));
    if (canRecover) popIn(this.recoverBtn.face, 0.6, 0.5);
    if (canDouble) popIn(this.doubleBtn.face, 0.6, 0.5);
  }

  update(dt: number): void {
    if (this.countT >= 1) return;
    this.countT = Math.min(1, this.countT + dt / 0.9);
    const k = 1 - Math.pow(1 - this.countT, 3);
    for (const key of ['coins', 'trophies', 'xp'] as const) {
      const v = Math.round(this.shown[key] + (this.target[key] - this.shown[key]) * k);
      this.rows[key].value.string = `${v > 0 ? '+' : ''}${v}`;
    }
  }

  layout(f: Frame): void {
    const { w, h } = f;
    this.dim.clear();
    this.dim.fillColor = hex('#06121C', 215);
    this.dim.rect(-w / 2, -h / 2, w, h);
    this.dim.fill();
    const k = Math.min(1, (f.top - f.bottom - 150) / (PH + 40), (f.right - f.left) / (PW + 80));
    this.panel.setScale(k, k);
    this.panel.setPosition(0, f.bottom + 150 + (PH / 2) * k + 10);
    const by = f.bottom + 62;
    const xs = [-260, -120, 110];
    this.bottom.forEach((b, i) => {
      b.node.setScale(k, k);
      b.node.setPosition(xs[i] * k, by);
    });
  }
}

/** White play triangle + text on a blue "watch ad" button. Returns the text label. */
function adGlyph(b: UiButton, text: string): Label {
  const g = makeGraphics('Play', b.face);
  const x = -b.w / 2 + 34;
  g.fillColor = Kit.outline;
  g.moveTo(x - 12, -18);
  g.lineTo(x + 20, 0);
  g.lineTo(x - 12, 18);
  g.close();
  g.fill();
  g.fillColor = hex('#FFFFFF');
  g.moveTo(x - 8, -12);
  g.lineTo(x + 13, 0);
  g.lineTo(x - 8, 12);
  g.close();
  g.fill();
  const l = caption(b.face, text, Math.round(b.h * 0.36), b.w - 70);
  l.node.setPosition(22, 0);
  b.label.string = '';
  return l;
}

function drawHouse(g: Graphics): void {
  for (const [grow, col] of [
    [5, Kit.outline],
    [0, hex('#FFFFFF')],
  ] as const) {
    g.fillColor = col;
    g.moveTo(-30 - grow, 2);
    g.lineTo(0, 30 + grow);
    g.lineTo(30 + grow, 2);
    g.close();
    g.fill();
    g.rect(-20 - grow, -26 - grow, 40 + grow * 2, 30 + grow);
    g.fill();
  }
  g.fillColor = Kit.amberLow;
  g.rect(-7, -26, 14, 18);
  g.fill();
}

function drawRetry(g: Graphics): void {
  // Circular arrow as a polyline (Graphics.arc is unreliable on native).
  const R = 22;
  const from = Math.PI * 0.4;
  const to = Math.PI * 2.0;
  const path = () => {
    for (let i = 0; i <= 16; i++) {
      const a = from + ((to - from) * i) / 16;
      const x = Math.cos(a) * R;
      const y = Math.sin(a) * R;
      if (i === 0) g.moveTo(x, y);
      else g.lineTo(x, y);
    }
  };
  for (const [w, col] of [
    [16, Kit.outline],
    [8, hex('#FFFFFF')],
  ] as const) {
    g.lineWidth = w;
    g.strokeColor = col;
    path();
    g.stroke();
  }
  // Arrow head at the end of the arc (pointing up, clockwise).
  for (const [grow, col] of [
    [5, Kit.outline],
    [0, hex('#FFFFFF')],
  ] as const) {
    g.fillColor = col;
    g.moveTo(R - 13 - grow, 2 - grow * 0.4);
    g.lineTo(R + 13 + grow, 2 - grow * 0.4);
    g.lineTo(R, 18 + grow);
    g.close();
    g.fill();
  }
}
