import { Graphics, Label, Node, tween } from 'cc';
import { t } from '../../i18n/i18n';
import { FP, HEAD_OY } from '../../sim/constants';
import { type CharacterNodes, Looks, makeCharacter, makeHead } from '../character';
import { hex, makeGraphics, makeNode } from '../draw';
import { type Profile, xpForLevel } from '../profile';
import { type Frame, Screen, fit, popIn, pulse } from './screen';
import { Styles, Theme } from './theme';
import { type UiButton, button, chip, chunkyBox, iconCoin, iconGem, iconTrophy, progressBar, text } from './widgets';

export type Difficulty = 'easy' | 'normal' | 'hard';

export interface HomeActions {
  online(): void;
  bot(d: Difficulty): void;
  local(): void;
}

const TAB_H = 104;
const TABS = ['shop', 'characters', 'play', 'club', 'events'] as const;

/**
 * Home: profile + currencies on top, the character on a stage, the big PLAY
 * on the right, a five-tab bar at the bottom (genre-standard layout, our look).
 */
export class HomeScreen extends Screen {
  private readonly bg: Graphics;
  private readonly topBar: Node;
  private readonly avatarName: Label;
  private readonly levelText: Label;
  private readonly xpBar: { node: Node; set: (t: number) => void };
  private readonly coins: { node: Node; value: Label };
  private readonly gems: { node: Node; value: Label };
  private readonly trophies: { node: Node; value: Label };
  private readonly stage: Node;
  private readonly hero: CharacterNodes;
  private readonly heroName: Label;
  private readonly modes: Node;
  private readonly playBtn: UiButton;
  private readonly diffBtn: UiButton;
  private readonly tabBar: Node;
  private readonly tabBg: Graphics;
  private readonly tabNodes: Node[] = [];
  private readonly toast: Label;
  private difficulty: Difficulty = 'normal';
  private time = 0;

  constructor(parent: Node, actions: HomeActions) {
    super('Home', parent);
    this.bg = makeGraphics('Backdrop', this.root);

    // Stage with the selected character.
    this.stage = makeNode('Stage', this.root);
    const podium = makeGraphics('Podium', this.stage);
    podium.fillColor = Theme.ink;
    podium.ellipse(0, 0, 190, 46);
    podium.fill();
    podium.fillColor = hex('#3A4A9A');
    podium.ellipse(0, 6, 180, 38);
    podium.fill();
    podium.fillColor = hex('#5E6FD0');
    podium.ellipse(0, 12, 150, 26);
    podium.fill();
    this.hero = makeCharacter(this.stage, Looks[0], 1, 'Hero');
    this.hero.root.setScale(2.3, 2.3);
    this.hero.root.setPosition(0, 10);
    this.heroName = fit(text('HeroName', this.stage, '', 34, Theme.yellow), 360);
    this.heroName.node.setPosition(0, -78);

    // Top bar: profile card + currencies.
    this.topBar = makeNode('TopBar', this.root);
    const card = makeNode('Profile', this.topBar, 360, 84);
    chunkyBox(makeGraphics('Box', card), 360, 84, Theme.panel, Theme.inkSoft, 20, 6);
    const av = makeNode('Avatar', card);
    av.setPosition(-136, 2);
    av.setScale(0.78, 0.78);
    makeHead(av, Looks[0], 1);
    this.avatarName = fit(text('Name', card, '', 28), 210);
    this.avatarName.horizontalAlign = Label.HorizontalAlign.LEFT;
    this.avatarName.node.setPosition(10, 16);
    this.xpBar = progressBar(card, 150, 18, Theme.gem);
    this.xpBar.node.setPosition(-20, -20);
    this.levelText = fit(text('Level', card, '', 22, Theme.yellow), 96);
    this.levelText.node.setPosition(110, -20);
    card.setPosition(0, 0);
    this.coins = chip(this.topBar, (g) => iconCoin(g));
    this.gems = chip(this.topBar, (g) => iconGem(g));
    this.trophies = chip(this.topBar, (g) => iconTrophy(g));

    // Modes: one big PLAY (online), then vs bot (+difficulty) and 2 players.
    this.modes = makeNode('Modes', this.root);
    this.playBtn = button(this.group, this.modes, '', 400, 132, Styles.play, () => actions.online());
    const playIcon = makeGraphics('PlayIcon', this.playBtn.face);
    playIcon.node.setPosition(-140, 4);
    drawBall(playIcon, 34);
    const playText = fit(text('PlayText', this.playBtn.face, t('menu.online'), 50), 250);
    playText.node.setPosition(36, 4);
    pulse(this.playBtn.node, 0.035, 1.3);

    const botBtn = button(this.group, this.modes, t('menu.vsBot'), 250, 84, Styles.blue, () => actions.bot(this.difficulty), 32);
    botBtn.node.setPosition(-75, -134);
    fit(botBtn.label, 220);
    this.diffBtn = button(this.group, this.modes, '', 130, 84, Styles.yellow, () => this.cycleDifficulty(), 26);
    this.diffBtn.node.setPosition(135, -134);
    fit(this.diffBtn.label, 112);
    const localBtn = button(this.group, this.modes, t('menu.twoPlayers'), 400, 76, Styles.grey, () => actions.local(), 30);
    localBtn.node.setPosition(0, -246);
    fit(localBtn.label, 360);
    this.updateDifficulty();

    // Bottom tab bar.
    this.tabBar = makeNode('TabBar', this.root);
    this.tabBg = makeGraphics('Bg', this.tabBar);
    for (const id of TABS) this.tabNodes.push(this.makeTab(id));

    this.toast = text('Toast', this.root, '', 34, Theme.yellow);
    this.toast.node.active = false;
  }

  private makeTab(id: (typeof TABS)[number]): Node {
    const n = makeNode(`Tab_${id}`, this.tabBar, 150, TAB_H);
    const active = id === 'play';
    const g = makeGraphics('Icon', n);
    g.node.setPosition(0, 14);
    drawTabIcon(g, id, active);
    const l = fit(text('Label', n, t(`tab.${id}`), active ? 24 : 21, active ? Theme.yellow : hex('#C9D1F0')), 140);
    l.node.setPosition(0, -30);
    // The PLAY tab is the current screen; the others are honest "coming soon".
    this.group.add({
      node: n,
      face: g.node,
      label: l,
      w: 150,
      h: TAB_H,
      enabled: true,
      onTap: () => {
        if (!active) this.showToast(t('ui.soon'));
      },
    });
    return n;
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
    n.active = true;
    popIn(n, 0, 0.7);
    tween(n).delay(1.3).call(() => (n.active = false)).start();
  }

  setProfile(p: Profile): void {
    this.avatarName.string = p.name;
    this.levelText.string = t('ui.level', { n: p.level });
    this.xpBar.set(p.xp / xpForLevel(p.level));
    this.coins.value.string = String(p.coins);
    this.gems.value.string = String(p.gems);
    this.trophies.value.string = String(p.trophies);
    this.heroName.string = p.name;
  }

  show(): void {
    super.show();
    popIn(this.modes, 0.05, 0.85);
    popIn(this.stage, 0, 0.9);
  }

  /** Idle animation of the showcased character (render-only). */
  update(dt: number): void {
    this.time += dt;
    const k = Math.sin(this.time * 2.2);
    this.hero.root.setScale(2.3 + k * 0.03, 2.3 - k * 0.03);
    this.hero.head.setPosition(0, HEAD_OY / FP + Math.sin(this.time * 2.2 + 0.6) * 2.5);
    this.hero.pupil.setPosition(Math.sin(this.time * 0.7) * 4, Math.cos(this.time * 0.9) * 2);
  }

  layout(f: Frame): void {
    const { w, h } = f;
    paintBackdrop(this.bg, w, h);

    const top = f.top;
    this.topBar.setPosition(0, top - 58);
    this.topBar.getChildByName('Profile')!.setPosition(f.left + 196, 0);
    // Currency chips shrink on narrow screens so they never cover the profile card.
    const avail = f.right - (f.left + 400);
    const k = Math.max(0.6, Math.min(1, avail / 640));
    const chipX = f.right - 100 * k;
    [this.trophies, this.gems, this.coins].forEach((c, i) => {
      c.node.setScale(k, k);
      c.node.setPosition(chipX - i * 210 * k, 0);
    });

    const midY = (top - 110 + (f.bottom + TAB_H)) / 2;
    this.stage.setPosition(f.left + (w > 1100 ? w * 0.27 : w * 0.25), midY - 100);
    this.modes.setPosition(f.right - 250, midY + 90);

    // Tab bar spans the full width; tabs spread inside the safe area.
    this.tabBar.setPosition(0, -h / 2 + TAB_H / 2);
    this.tabBg.clear();
    this.tabBg.fillColor = Theme.ink;
    this.tabBg.rect(-w / 2, -TAB_H / 2, w, TAB_H + 6);
    this.tabBg.fill();
    this.tabBg.fillColor = Theme.inkSoft;
    this.tabBg.rect(-w / 2, -TAB_H / 2, w, TAB_H);
    this.tabBg.fill();
    const span = f.right - f.left;
    const step = span / TABS.length;
    this.tabNodes.forEach((n, i) => {
      n.setPosition(f.left + step * (i + 0.5), 0);
      if (TABS[i] === 'play') {
        // Raised active tab.
        this.tabBg.fillColor = Theme.panelLight;
        this.tabBg.roundRect(f.left + step * i + 8, -TAB_H / 2 + 6, step - 16, TAB_H + 10, 18);
        this.tabBg.fill();
      }
    });
    this.toast.node.setPosition(0, 40);
  }
}

function paintBackdrop(g: Graphics, w: number, h: number): void {
  g.clear();
  g.fillColor = hex('#1B2A6B');
  g.rect(-w / 2, -h / 2, w, h);
  g.fill();
  // Soft concentric light behind the stage (no textures needed).
  const cx = -w * 0.22;
  const cy = -h * 0.05;
  const rings = ['#22348A', '#2A3FA0', '#3349B4', '#3D55C6'];
  rings.forEach((c, i) => {
    g.fillColor = hex(c);
    g.circle(cx, cy, h * (0.62 - i * 0.12));
    g.fill();
  });
  // Diagonal stripes for depth.
  g.fillColor = hex('#FFFFFF', 14);
  for (let x = -w; x < w; x += 140) {
    g.moveTo(x, -h / 2);
    g.lineTo(x + 70, -h / 2);
    g.lineTo(x + 70 + h * 0.5, h / 2);
    g.lineTo(x + h * 0.5, h / 2);
    g.close();
  }
  g.fill();
}

function drawBall(g: Graphics, r: number): void {
  g.fillColor = Theme.ink;
  g.circle(0, 0, r + 4);
  g.fill();
  g.fillColor = hex('#D8F04A');
  g.circle(0, 0, r);
  g.fill();
  g.lineWidth = 4;
  g.strokeColor = Theme.white;
  g.arc(-r * 1.25, 0, r * 0.95, -0.75, 0.75, true);
  g.stroke();
  g.arc(r * 1.25, 0, r * 0.95, Math.PI - 0.75, Math.PI + 0.75, true);
  g.stroke();
}

function drawTabIcon(g: Graphics, id: (typeof TABS)[number], active: boolean): void {
  const c = active ? Theme.yellow : hex('#C9D1F0');
  g.fillColor = c;
  g.strokeColor = c;
  g.lineWidth = 5;
  switch (id) {
    case 'shop':
      g.roundRect(-20, -18, 40, 30, 6);
      g.fill();
      g.arc(0, 12, 11, 0, Math.PI, true);
      g.stroke();
      break;
    case 'characters':
      g.circle(0, 8, 13);
      g.fill();
      g.roundRect(-18, -22, 36, 18, 9);
      g.fill();
      break;
    case 'play':
      drawBall(g, 22);
      break;
    case 'club':
      g.moveTo(-20, 18);
      g.lineTo(20, 18);
      g.lineTo(18, -6);
      g.lineTo(0, -24);
      g.lineTo(-18, -6);
      g.close();
      g.fill();
      break;
    case 'events':
      for (let i = 0; i < 5; i++) {
        const a = Math.PI / 2 + (i * 2 * Math.PI) / 5;
        const b = a + Math.PI / 5;
        if (i === 0) g.moveTo(Math.cos(a) * 22, Math.sin(a) * 22);
        else g.lineTo(Math.cos(a) * 22, Math.sin(a) * 22);
        g.lineTo(Math.cos(b) * 9, Math.sin(b) * 9);
      }
      g.close();
      g.fill();
      break;
  }
}

export { drawBall };
