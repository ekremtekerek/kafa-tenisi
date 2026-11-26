import { Graphics, Label, Node, tween } from 'cc';
import { t } from '../../i18n/i18n';
import { FP, HEAD_OY } from '../../sim/constants';
import { paintArena } from '../arena';
import { type CharacterNodes, Looks, makeCharacter } from '../character';
import { type IconName, hex, icon, makeGraphics, makeNode, setShown } from '../draw';
import { GROUND_PAD, WORLD_H, WORLD_TOP, WORLD_W } from '../MatchView';
import { type Profile, xpForLevel } from '../profile';
import { type Frame, Screen, fit, popIn, pulse } from './screen';
import { Styles, Theme } from './theme';
import { CHIP_ICON, type UiButton, button, chip, progressBar, text } from './widgets';

export type Difficulty = 'easy' | 'normal' | 'hard';

export interface HomeActions {
  online(): void;
  bot(d: Difficulty): void;
  local(): void;
}

const BAR_H = 150;
const CURRENCY_W = 200;
const TROPHY_W = 160;
const PLUS = 42;

/**
 * Home, laid out like the genre leader (its layout grammar, our own look):
 * arena backdrop, the player's character on a podium with a name plate,
 * level/XP + currencies on top, and a bottom action bar with a big PLAY.
 */
export class HomeScreen extends Screen {
  private readonly world: Node;
  private readonly podium: Node;
  private readonly hero: CharacterNodes;
  private readonly plateName: Label;
  private readonly topBar: Node;
  private readonly topBand: Graphics;
  private readonly levelNum: Label;
  private readonly xpBar: { node: Node; set: (t: number) => void };
  private readonly xpText: Label;
  private readonly coins: { node: Node; value: Label };
  private readonly gems: { node: Node; value: Label };
  private readonly trophies: { node: Node; value: Label };
  private readonly levelBox: Node;
  private readonly bar: Node;
  private readonly barBg: Graphics;
  private readonly playBtn: UiButton;
  private readonly tiles: UiButton[] = [];
  private readonly diffBtn: UiButton;
  private readonly toast: Label;
  private difficulty: Difficulty = 'normal';
  private time = 0;

  constructor(parent: Node, actions: HomeActions) {
    super('Home', parent);

    // Arena in world space (same transform as the match view).
    this.world = makeNode('World', this.root);
    paintArena(makeGraphics('Arena', this.world), { worldW: WORLD_W, bottom: -GROUND_PAD, top: WORLD_TOP });

    // Podium + character + name plate at centre court.
    this.podium = makeNode('Podium', this.world);
    this.podium.setPosition(WORLD_W / 2, 0);
    const pg = makeGraphics('Base', this.podium);
    pg.fillColor = Theme.ink;
    pg.roundRect(-150, -46, 300, 70, 26);
    pg.fill();
    pg.fillColor = hex('#2A3A8C');
    pg.roundRect(-144, -40, 288, 58, 22);
    pg.fill();
    pg.fillColor = hex('#4C63D2');
    pg.ellipse(0, 18, 144, 26);
    pg.fill();
    pg.fillColor = hex('#7F95FF');
    pg.ellipse(0, 22, 120, 16);
    pg.fill();
    this.hero = makeCharacter(this.podium, Looks[0], 1, 'Hero');
    this.hero.root.setScale(1.9, 1.9);
    this.hero.root.setPosition(0, 22);
    this.plateName = fit(text('Plate', this.podium, '', 28, Theme.yellow), 260);
    this.plateName.node.setPosition(0, -14);

    // Top bar: level star + XP, currencies with "+", on a dark band so it
    // always separates from the arena behind it.
    this.topBand = makeGraphics('TopBand', this.root);
    this.topBar = makeNode('TopBar', this.root);
    this.levelBox = makeNode('Level', this.topBar, 300, 64);
    const lg = makeGraphics('Box', this.levelBox);
    lg.fillColor = Theme.ink;
    lg.roundRect(-110, -26, 260, 52, 26);
    lg.fill();
    lg.fillColor = hex('#000000', 120);
    lg.roundRect(-106, -22, 252, 44, 22);
    lg.fill();
    this.xpBar = progressBar(this.levelBox, 200, 22, hex('#B388FF'));
    this.xpBar.node.setPosition(24, 0);
    this.xpText = text('Xp', this.levelBox, '', 20);
    this.xpText.node.setPosition(24, 0);
    icon('star', this.levelBox, 104).setPosition(-112, 2);
    this.levelNum = text('Num', this.levelBox, '1', 32);
    this.levelNum.node.setPosition(-112, -2);
    this.coins = this.currency('coin');
    this.gems = this.currency('gem');
    this.trophies = chip(this.topBar, 'trophy', TROPHY_W);

    // Bottom action bar.
    this.bar = makeNode('ActionBar', this.root);
    this.barBg = makeGraphics('Bg', this.bar);
    this.playBtn = button(this.group, this.bar, '', 400, 128, Styles.blue, () => actions.online());
    icon('ball', this.playBtn.face, 104).setPosition(-128, 4);
    const playText = fit(text('Play', this.playBtn.face, t('tab.play'), 64, Theme.yellow), 230);
    playText.node.setPosition(54, 14);
    playText.node.angle = 4;
    const sub = fit(text('Sub', this.playBtn.face, t('menu.online'), 26), 230);
    sub.node.setPosition(54, -34);
    pulse(this.playBtn.node, 0.03, 1.4);

    this.tiles.push(this.tile(t('menu.vsBot'), drawBot, () => actions.bot(this.difficulty)));
    this.tiles.push(this.tile(t('menu.twoPlayers'), drawTwo, () => actions.local()));
    this.tiles.push(this.tile(t('tab.characters'), drawShirt, () => this.showToast(t('ui.soon'))));
    // Difficulty badge on the tile corner (tap cycles easy / normal / hard).
    this.diffBtn = button(this.group, this.tiles[0].face, '', 112, 38, Styles.yellow, () => this.cycleDifficulty(), 20);
    this.diffBtn.node.setPosition(52, 62);
    fit(this.diffBtn.label, 100);
    this.updateDifficulty();

    this.toast = text('Toast', this.root, '', 36, Theme.yellow);
    setShown(this.toast.node, false);
  }

  private currency(iconName: IconName): { node: Node; value: Label } {
    const c = chip(this.topBar, iconName, CURRENCY_W);
    // Green "+" centred on the chip's right end (shop entry point; shop comes later).
    const plus = button(this.group, c.node, '+', PLUS, PLUS, Styles.play, () => this.showToast(t('ui.soon')), 32);
    plus.node.setPosition(CURRENCY_W / 2, 2);
    return c;
  }

  private tile(caption: string, icon: (g: Graphics) => void, onTap: () => void): UiButton {
    const b = button(this.group, this.bar, '', 190, 128, { face: hex('#5A6AA8'), depth: hex('#33407A'), text: Theme.yellow }, onTap);
    const g = makeGraphics('Icon', b.face);
    g.node.setPosition(0, 18);
    icon(g);
    const l = fit(text('Caption', b.face, caption, 26, Theme.yellow), 176);
    l.node.setPosition(0, -40);
    return b;
  }

  private cycleDifficulty(): void {
    this.difficulty = this.difficulty === 'easy' ? 'normal' : this.difficulty === 'normal' ? 'hard' : 'easy';
    this.updateDifficulty();
    popIn(this.diffBtn.node, 0, 0.85);
  }

  private updateDifficulty(): void {
    this.diffBtn.label.string = t(`diff.${this.difficulty}`);
  }

  private showToast(msg: string): void {
    const n = this.toast.node;
    this.toast.string = msg;
    setShown(n, true);
    popIn(n, 0, 0.7);
    tween(n).delay(1.3).call(() => setShown(n, false)).start();
  }

  setProfile(p: Profile): void {
    this.plateName.string = p.name;
    this.levelNum.string = String(p.level);
    const need = xpForLevel(p.level);
    this.xpBar.set(p.xp / need);
    this.xpText.string = `${p.xp}/${need}`;
    this.coins.value.string = String(p.coins);
    this.gems.value.string = String(p.gems);
    this.trophies.value.string = String(p.trophies);
  }

  show(): void {
    super.show();
    popIn(this.bar, 0.05, 0.85);
    popIn(this.podium, 0, 0.9);
  }

  /** Idle animation of the showcased character (render-only). */
  update(dt: number): void {
    this.time += dt;
    const k = Math.sin(this.time * 2.2);
    this.hero.root.setScale(1.9 + k * 0.025, 1.9 - k * 0.025);
    this.hero.head.setPosition(0, HEAD_OY / FP + Math.sin(this.time * 2.2 + 0.6) * 2.5);
    this.hero.pupil.setPosition(Math.sin(this.time * 0.7) * 4, Math.cos(this.time * 0.9) * 2);
  }

  layout(f: Frame): void {
    const { w, h } = f;
    // Same contain-fit as the match view, so home and match share one arena look.
    const s = Math.min(w / WORLD_W, h / WORLD_H);
    const groundY = -h / 2 + (h - WORLD_H * s) / 2 + GROUND_PAD * s;
    this.world.setScale(s, s);
    this.world.setPosition((-WORLD_W * s) / 2, groundY);
    // Lift the podium so the action bar never covers the character.
    const barTop = f.bottom + BAR_H;
    const lift = Math.max(0, barTop + 70 - groundY) / s;
    this.podium.setPosition(WORLD_W / 2, lift);

    // Top bar on a fading dark band.
    const tb = this.topBand;
    tb.clear();
    const bandTop = h / 2;
    const steps: [number, number][] = [
      [96, 230],
      [112, 150],
      [128, 80],
    ];
    for (const [hh, a] of steps) {
      tb.fillColor = hex('#0B132B', a);
      tb.rect(-w / 2, bandTop - hh - (h / 2 - f.top), w, hh + (h / 2 - f.top));
      tb.fill();
    }
    this.topBar.setPosition(0, f.top - 46);
    this.levelBox.setPosition(f.left + 150, 0);
    // Lay the chips out right-to-left by their real extents (icon overhang on
    // the left, "+" on the right) with a fixed gap: nothing ever overlaps.
    const chips: [typeof this.coins, number, number][] = [
      [this.trophies, TROPHY_W / 2 + CHIP_ICON / 2, TROPHY_W / 2 + 6],
      [this.gems, CURRENCY_W / 2 + CHIP_ICON / 2, CURRENCY_W / 2 + PLUS / 2 + 8],
      [this.coins, CURRENCY_W / 2 + CHIP_ICON / 2, CURRENCY_W / 2 + PLUS / 2 + 8],
    ];
    const GAP = 22;
    const need = chips.reduce((sum, [, l, r]) => sum + l + r, 0) + GAP * (chips.length - 1);
    const avail = f.right - (f.left + 330);
    const k = Math.max(0.55, Math.min(1, avail / need));
    let cx = f.right;
    for (const [c, leftExt, rightExt] of chips) {
      cx -= rightExt * k;
      c.node.setScale(k, k);
      c.node.setPosition(cx, 0);
      cx -= (leftExt + GAP) * k;
    }

    // Bottom action bar: PLAY first, tiles after it.
    this.bar.setPosition(0, f.bottom + BAR_H / 2 - 6);
    this.barBg.clear();
    this.barBg.fillColor = Theme.ink;
    this.barBg.rect(-w / 2, -BAR_H / 2 - 400, w, BAR_H + 400 - 4);
    this.barBg.fill();
    this.barBg.fillColor = hex('#1B2A6B');
    this.barBg.rect(-w / 2, -BAR_H / 2 - 400, w, BAR_H + 400 - 10);
    this.barBg.fill();
    const span = f.right - f.left;
    const total = 400 + 3 * 190 + 3 * 22;
    // Keep a margin from both screen edges (curved displays, cases).
    const g = Math.min(1, (span - 60) / total);
    let x = -total / 2;
    this.playBtn.node.setPosition((x + 200) * g, 0);
    this.playBtn.node.setScale(g, g);
    x += 400 + 22;
    for (const tile of this.tiles) {
      tile.node.setPosition((x + 95) * g, 0);
      tile.node.setScale(g, g);
      x += 190 + 22;
    }
    this.toast.node.setPosition(0, 60);
  }
}

// ---------------------------------------------------------------- icons

export function drawBall(g: Graphics, r: number): void {
  g.fillColor = Theme.ink;
  g.circle(0, 0, r + 4);
  g.fill();
  g.fillColor = hex('#D8F04A');
  g.circle(0, 0, r);
  g.fill();
  g.lineWidth = Math.max(3, r / 9);
  g.strokeColor = Theme.white;
  g.arc(-r * 1.25, 0, r * 0.95, -0.75, 0.75, true);
  g.stroke();
  g.arc(r * 1.25, 0, r * 0.95, Math.PI - 0.75, Math.PI + 0.75, true);
  g.stroke();
}

function drawBot(g: Graphics): void {
  g.fillColor = Theme.ink;
  g.roundRect(-34, -26, 68, 56, 14);
  g.fill();
  g.fillColor = hex('#C9D1F0');
  g.roundRect(-30, -22, 60, 48, 11);
  g.fill();
  g.fillColor = hex('#2EC4B6');
  g.circle(-13, 4, 8);
  g.circle(13, 4, 8);
  g.fill();
  g.fillColor = Theme.ink;
  g.rect(-3, 26, 6, 12);
  g.circle(0, 40, 6);
  g.fill();
}

function drawTwo(g: Graphics): void {
  for (const [x, c] of [
    [-16, '#FF6B57'],
    [16, '#2EC4B6'],
  ] as const) {
    g.fillColor = Theme.ink;
    g.circle(x, 10, 19);
    g.roundRect(x - 22, -30, 44, 26, 12);
    g.fill();
    g.fillColor = hex('#F5C6A5');
    g.circle(x, 10, 15);
    g.fill();
    g.fillColor = hex(c);
    g.roundRect(x - 18, -26, 36, 18, 9);
    g.fill();
  }
}

function drawShirt(g: Graphics): void {
  g.fillColor = Theme.ink;
  g.moveTo(-36, 14);
  g.lineTo(-18, 30);
  g.lineTo(18, 30);
  g.lineTo(36, 14);
  g.lineTo(26, 0);
  g.lineTo(22, -30);
  g.lineTo(-22, -30);
  g.lineTo(-26, 0);
  g.close();
  g.fill();
  g.fillColor = hex('#FF6B57');
  g.moveTo(-31, 13);
  g.lineTo(-16, 26);
  g.lineTo(16, 26);
  g.lineTo(31, 13);
  g.lineTo(22, 2);
  g.lineTo(18, -26);
  g.lineTo(-18, -26);
  g.lineTo(-22, 2);
  g.close();
  g.fill();
  g.fillColor = Theme.white;
  g.rect(-4, -26, 8, 52);
  g.fill();
}
