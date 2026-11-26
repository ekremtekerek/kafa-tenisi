import { Graphics, Label, Node, UITransform, tween } from 'cc';
import { t } from '../../i18n/i18n';
import { FP, HEAD_OY } from '../../sim/constants';
import { type CharacterNodes, Looks, makeCharacter, makeHead } from '../character';
import { type IconName, backdrop, hex, icon, makeGraphics, makeNode, setShown } from '../draw';
import { paintLobby } from '../lobby';
import { type Profile, xpForLevel } from '../profile';
import { type Frame, Screen, fit, popIn, pulse } from './screen';
import { type ButtonStyle, Styles, Theme } from './theme';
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
const TILE_W = 196;
const PLAY_W = 320;
const TILE_H = 124;
const TILE_GAP = 18;
/** Glassy steel tiles of the lobby action bar. */
const TILE: ButtonStyle = { face: hex('#7F96C6'), depth: hex('#41557F'), text: Theme.yellow };

/**
 * Lobby (genre-standard layout, our own look): front-facing stadium, the
 * player's character on a glass podium in the middle, two side podiums,
 * avatar + level + currencies on top, five big tiles at the bottom.
 */
export class HomeScreen extends Screen {
  private readonly bg: Graphics;
  private readonly painted: Node | null;
  private readonly center: Node;
  private readonly hero: CharacterNodes;
  private readonly plateName: Label;
  private readonly sideL: Node;
  private readonly sideR: Node;
  private readonly topBand: Graphics;
  private readonly topBar: Node;
  private readonly avatar: Node;
  private readonly levelBox: Node;
  private readonly levelNum: Label;
  private readonly xpBar: { node: Node; set: (t: number) => void };
  private readonly xpText: Label;
  private readonly coins: { node: Node; value: Label };
  private readonly gems: { node: Node; value: Label };
  private readonly trophies: { node: Node; value: Label };
  private readonly bar: Node;
  private readonly tiles: UiButton[] = [];
  private readonly diffBtn: UiButton;
  private readonly toast: Label;
  private difficulty: Difficulty = 'normal';
  private time = 0;

  constructor(parent: Node, actions: HomeActions) {
    super('Home', parent);
    const soon = () => this.showToast(t('ui.soon'));
    this.bg = makeGraphics('Lobby', this.root);
    this.painted = backdrop('lobby', this.root);

    // Centre podium + character + name plate.
    this.center = makeNode('Center', this.root);
    podium(this.center, 230);
    this.hero = makeCharacter(this.center, Looks[0], 1, 'Hero');
    this.hero.root.setScale(2.1, 2.1);
    this.hero.root.setPosition(0, 26);
    this.plateName = fit(text('Plate', this.center, '', 30), 300);
    this.plateName.node.setPosition(0, -16);

    // Side podiums (characters / shop): honest "coming soon" for now.
    this.sideL = this.side('cards', t('tab.characters'), soon);
    this.sideR = this.side('chest', t('tab.shop'), soon);

    // Top: dark band, avatar, level star + XP, currencies.
    this.topBand = makeGraphics('TopBand', this.root);
    this.topBar = makeNode('TopBar', this.root);
    this.avatar = makeNode('Avatar', this.topBar, 96, 96);
    const ring = makeGraphics('Ring', this.avatar);
    ring.fillColor = Theme.ink;
    ring.circle(0, 0, 48);
    ring.fill();
    ring.fillColor = Theme.play;
    ring.circle(0, 0, 44);
    ring.fill();
    ring.fillColor = hex('#2A3A8C');
    ring.circle(0, 0, 36);
    ring.fill();
    const head = makeNode('Head', this.avatar);
    head.setScale(0.78, 0.78);
    head.setPosition(0, -2);
    makeHead(head, Looks[0], 1);
    this.group.add({ node: this.avatar, face: head, label: this.plateName, w: 96, h: 96, enabled: true, onTap: soon });

    this.levelBox = makeNode('Level', this.topBar, 260, 64);
    const lg = makeGraphics('Box', this.levelBox);
    lg.fillColor = Theme.ink;
    lg.roundRect(-96, -24, 230, 48, 24);
    lg.fill();
    lg.fillColor = hex('#000000', 120);
    lg.roundRect(-92, -20, 222, 40, 20);
    lg.fill();
    this.xpBar = progressBar(this.levelBox, 170, 20, hex('#B388FF'));
    this.xpBar.node.setPosition(34, 0);
    this.xpText = text('Xp', this.levelBox, '', 20);
    this.xpText.node.setPosition(34, 0);
    icon('star', this.levelBox, 92).setPosition(-96, 2);
    this.levelNum = text('Num', this.levelBox, '1', 30);
    this.levelNum.node.setPosition(-96, -1);

    this.coins = this.currency('coin');
    this.gems = this.currency('gem');
    this.trophies = chip(this.topBar, 'trophy', TROPHY_W);

    // Bottom: five big tiles.
    this.bar = makeNode('ActionBar', this.root);
    const play = this.tile(PLAY_W, '', () => actions.online());
    icon('ball', play.face, 100).setPosition(-92, 2);
    const playText = fit(text('Play', play.face, t('tab.play'), 58, Theme.yellow), 170);
    playText.node.setPosition(56, 12);
    const sub = fit(text('Sub', play.face, t('menu.online'), 24), 170);
    sub.node.setPosition(56, -34);
    pulse(play.node, 0.03, 1.4);
    this.tiles.push(play);

    const bot = this.iconTile(t('menu.vsBot'), (g) => drawBot(g), () => actions.bot(this.difficulty));
    this.tiles.push(bot);
    this.tiles.push(this.iconTile(t('menu.twoPlayers'), (g) => drawTwo(g), () => actions.local()));
    this.tiles.push(this.iconTile(t('tab.events'), 'trophy', soon, true));
    this.tiles.push(this.iconTile(t('tab.club'), 'shield', soon, true));

    this.diffBtn = button(this.group, bot.face, '', 112, 38, Styles.yellow, () => this.cycleDifficulty(), 20);
    this.diffBtn.node.setPosition(46, 62);
    fit(this.diffBtn.label, 100);
    this.updateDifficulty();

    this.toast = text('Toast', this.root, '', 36, Theme.yellow);
    setShown(this.toast.node, false);
  }

  private side(iconName: IconName, caption: string, onTap: () => void): Node {
    const n = makeNode('Side_' + iconName, this.root, 240, 240);
    podium(n, 150);
    icon(iconName, n, 170).setPosition(0, 70);
    const l = fit(text('Label', n, caption, 30, Theme.yellow), 220);
    l.node.setPosition(0, -14);
    this.group.add({ node: n, face: n.getChildByName('Icon_' + iconName) ?? n, label: l, w: 260, h: 240, enabled: true, onTap });
    return n;
  }

  private currency(iconName: IconName): { node: Node; value: Label } {
    const c = chip(this.topBar, iconName, CURRENCY_W);
    // Green "+" centred on the chip's right end (shop entry point; shop comes later).
    const plus = button(this.group, c.node, '+', PLUS, PLUS, Styles.play, () => this.showToast(t('ui.soon')), 32);
    plus.node.setPosition(CURRENCY_W / 2, 2);
    return c;
  }

  private tile(w: number, caption: string, onTap: () => void): UiButton {
    return button(this.group, this.bar, caption, w, TILE_H, TILE, onTap);
  }

  /** Square tile: big icon, yellow caption, optional lock badge. */
  private iconTile(caption: string, art: IconName | ((g: Graphics) => void), onTap: () => void, locked = false): UiButton {
    const b = this.tile(TILE_W, '', onTap);
    if (typeof art === 'string') icon(art, b.face, 84).setPosition(0, 16);
    else {
      const g = makeGraphics('Icon', b.face);
      g.node.setPosition(0, 18);
      art(g);
    }
    const l = fit(text('Caption', b.face, caption, 26, Theme.yellow), TILE_W - 16);
    l.node.setPosition(0, -40);
    if (locked) icon('lock', b.face, 44).setPosition(TILE_W / 2 - 22, TILE_H / 2 - 18);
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
    popIn(this.center, 0, 0.9);
    popIn(this.sideL, 0.08, 0.8);
    popIn(this.sideR, 0.12, 0.8);
  }

  /** Idle animation (render-only): breathing character, bobbing side items. */
  update(dt: number): void {
    this.time += dt;
    const k = Math.sin(this.time * 2.2);
    this.hero.root.setScale(2.1 + k * 0.03, 2.1 - k * 0.03);
    this.hero.head.setPosition(0, HEAD_OY / FP + Math.sin(this.time * 2.2 + 0.6) * 2.5);
    this.hero.pupil.setPosition(Math.sin(this.time * 0.7) * 4, Math.cos(this.time * 0.9) * 2);
    const bob = Math.sin(this.time * 1.8) * 5;
    this.sideL.getChildByName('Icon_cards')?.setPosition(0, 70 + bob);
    this.sideR.getChildByName('Icon_chest')?.setPosition(0, 70 - bob);
  }

  layout(f: Frame): void {
    const { w, h } = f;
    if (this.painted) {
      // Cover the screen, keeping the court (lower half) in view.
      const s = Math.max(w / 2048, h / 1152);
      this.painted.getComponent(UITransform)!.setContentSize(2048 * s, 1152 * s);
      this.painted.setPosition(0, (1152 * s - h) / 2 * 0.35);
      this.bg.clear();
    } else {
      paintLobby(this.bg, w, h);
    }

    // Podiums on the court: hero in the middle, side items on the flanks.
    const floorY = f.bottom + BAR_H + 70;
    this.center.setPosition(0, floorY);
    const side = Math.min(w * 0.31, 470);
    this.sideL.setPosition(-side, floorY + 30);
    this.sideR.setPosition(side, floorY + 30);

    // Top band + bar.
    const tb = this.topBand;
    tb.clear();
    const inset = h / 2 - f.top;
    for (const [hh, a] of [
      [100, 220],
      [116, 140],
      [132, 70],
    ] as const) {
      tb.fillColor = hex('#0B132B', a);
      tb.rect(-w / 2, h / 2 - hh - inset, w, hh + inset);
      tb.fill();
    }
    this.topBar.setPosition(0, f.top - 50);
    this.avatar.setPosition(f.left + 52, 0);
    this.levelBox.setPosition(f.left + 216, 0);

    // Currency chips right-to-left by their real extents, fixed gap.
    const chips: [{ node: Node }, number, number][] = [
      [this.trophies, TROPHY_W / 2 + CHIP_ICON / 2, TROPHY_W / 2 + 6],
      [this.gems, CURRENCY_W / 2 + CHIP_ICON / 2, CURRENCY_W / 2 + PLUS / 2 + 8],
      [this.coins, CURRENCY_W / 2 + CHIP_ICON / 2, CURRENCY_W / 2 + PLUS / 2 + 8],
    ];
    const GAP = 22;
    const need = chips.reduce((sum, [, l, r]) => sum + l + r, 0) + GAP * (chips.length - 1);
    const avail = f.right - (f.left + 380);
    const k = Math.max(0.55, Math.min(1, avail / need));
    let cx = f.right;
    for (const [c, leftExt, rightExt] of chips) {
      cx -= rightExt * k;
      c.node.setScale(k, k);
      c.node.setPosition(cx, 0);
      cx -= (leftExt + GAP) * k;
    }

    // Bottom tiles, centred, scaled to the safe width.
    this.bar.setPosition(0, f.bottom + BAR_H / 2 - 4);
    const widths = [PLAY_W, TILE_W, TILE_W, TILE_W, TILE_W];
    const total = widths.reduce((a, b) => a + b, 0) + TILE_GAP * (widths.length - 1);
    const g = Math.min(1, (f.right - f.left - 40) / total);
    let x = -total / 2;
    this.tiles.forEach((tile, i) => {
      tile.node.setScale(g, g);
      tile.node.setPosition((x + widths[i] / 2) * g, 0);
      x += widths[i] + TILE_GAP;
    });
    this.toast.node.setPosition(0, 40);
  }
}

/** Glass podium (top ellipse + front band) of the given half-width. */
function podium(parent: Node, r: number): void {
  const g = makeGraphics('Podium', parent);
  g.fillColor = Theme.ink;
  g.roundRect(-r - 6, -50, (r + 6) * 2, 72, 30);
  g.fill();
  g.fillColor = hex('#5D74B8');
  g.roundRect(-r, -44, r * 2, 60, 26);
  g.fill();
  g.fillColor = hex('#46598F');
  g.roundRect(-r, -44, r * 2, 22, 11);
  g.fill();
  g.fillColor = Theme.ink;
  g.ellipse(0, 16, r + 6, r * 0.2 + 6);
  g.fill();
  g.fillColor = hex('#C9D6F2');
  g.ellipse(0, 16, r, r * 0.2);
  g.fill();
  g.fillColor = hex('#E8EEFC');
  g.ellipse(0, 20, r * 0.78, r * 0.12);
  g.fill();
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
  g.roundRect(-36, -28, 72, 60, 15);
  g.fill();
  g.fillColor = hex('#E1E7F7');
  g.roundRect(-32, -24, 64, 52, 12);
  g.fill();
  g.fillColor = hex('#2EC4B6');
  g.circle(-14, 4, 9);
  g.circle(14, 4, 9);
  g.fill();
  g.fillColor = Theme.ink;
  g.rect(-3, 28, 6, 12);
  g.circle(0, 42, 7);
  g.fill();
}

function drawTwo(g: Graphics): void {
  for (const [x, c] of [
    [-17, '#FF6B57'],
    [17, '#2EC4B6'],
  ] as const) {
    g.fillColor = Theme.ink;
    g.circle(x, 12, 20);
    g.roundRect(x - 23, -30, 46, 28, 12);
    g.fill();
    g.fillColor = hex('#F5C6A5');
    g.circle(x, 12, 16);
    g.fill();
    g.fillColor = hex(c);
    g.roundRect(x - 19, -26, 38, 20, 9);
    g.fill();
  }
}
