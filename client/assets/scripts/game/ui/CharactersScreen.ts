import { Color, Graphics, Label, Node, UITransform } from 'cc';
import { t } from '../../i18n/i18n';
import { FP, HEAD_OY } from '../../sim/constants';
import { MAX_LEVEL, ROSTER, type Stats, cardsToUpgrade, coinsToUpgrade, powerOf, statsFor, withBonus } from '../../sim/roster';
import { type CharacterNodes, Looks, makeCharacter, makeHead } from '../character';
import { type IconName, backdrop, hex, icon, makeGraphics, makeNode, setShown } from '../draw';
import { ACCESSORIES, ACC_CATEGORIES, ACC_MAX_LEVEL, ACC_STAT, type AccCategory, type AccDef, accBonus, accCards, accCoins } from '../../meta/accessories';
import { glassesFrame } from '../character';
import { gearColors, kitColor } from '../gearfx';
import { accStats, accs, buyMissingAccCards, canUpgradeAcc, equipAcc, missingAccCards, missingAccPrice, upgradeAcc, wear } from '../profile';
import { Sprite } from 'cc';
import { type Profile, buyMissingCards, canUpgrade, charLevel, missingCards, missingCardsPrice, owns, selectChar, upgradeChar } from '../profile';
import { type Frame, Screen, popIn } from './screen';
import { Kit, Tones, block, caption, currencyPill, textButton } from './kit';
import { type UiButton, progressBar } from './widgets';

/** Rarity colours: card band and name tag. */
export const RARITY_COLOR: readonly Color[] = [hex('#8E97A8'), hex('#2F9BFF'), hex('#B04CFF'), hex('#FF9F1A')];

const CARD_W = 168;
const CARD_H = 190;
const PANEL_W = 470;
const STATS: { key: keyof Stats; icon: IconName }[] = [
  { key: 'spd', icon: 'spd' },
  { key: 'jmp', icon: 'jmp' },
  { key: 'pwr', icon: 'pwr' },
  { key: 'size', icon: 'size' },
];

interface Card {
  btn: UiButton;
  dim: Graphics;
  lock: Node;
  lvl: Label;
  sel: Graphics;
}

interface StatRow {
  node: Node;
  bar: { node: Node; set: (t: number) => void };
  value: Label;
}

/**
 * Characters (genre layout): name/level/rarity top-left, cards + Upgrade on
 * the left, the figure in the middle with Select, the power panel with four
 * stat bars on the right, the roster strip at the bottom.
 */
export class CharactersScreen extends Screen {
  private readonly painted: Node | null;
  private readonly shade: Graphics;
  private readonly title: Label;
  private readonly sub: Label;
  private readonly rarityTag: Label;
  private readonly desc: Label;
  private readonly stage: Node;
  private figure: CharacterNodes | null = null;
  private figureLook = -1;
  private readonly upgradePanel: Node;
  private readonly cardsBar: { node: Node; set: (t: number) => void };
  private readonly cardsText: Label;
  private readonly upgradeBtn: UiButton;
  private readonly upgradeCost: Label;
  private readonly cardsBtn: UiButton;
  private readonly cardsCost: Label;
  private readonly selectBtn: UiButton;
  private readonly lockedHint: Label;
  private readonly panel: Node;
  private readonly power: Label;
  private readonly rows: StatRow[] = [];
  private readonly coins: { node: Node; value: Label; width: number };
  private readonly close: UiButton;
  private readonly strip: Node;
  private readonly cards: Card[] = [];
  private readonly toast: Label;
  private profile: Profile | null = null;
  private look = 0;
  /** Which tab: the characters, or an accessory category. */
  private tab: 'char' | AccCategory = 'char';
  private accId = '';
  private readonly tabs: { key: 'char' | AccCategory; btn: UiButton }[] = [];
  private readonly accStrip: Node;
  private readonly accCards: { def: AccDef; btn: UiButton; dim: Graphics; lock: Node; gate: Label; lvl: Label; sel: Graphics; prog: Label }[] = [];
  private time = 0;

  constructor(parent: Node, private readonly onClose: () => void) {
    super('Characters', parent);
    this.painted = backdrop('lobbyblur', this.root);
    this.shade = makeGraphics('Shade', this.root);

    this.title = caption(this.root, '', 64, 520, Kit.amber);
    this.title.horizontalAlign = Label.HorizontalAlign.LEFT;
    this.sub = caption(this.root, '', 34, 420);
    this.sub.horizontalAlign = Label.HorizontalAlign.LEFT;
    this.rarityTag = caption(this.root, '', 30, 260);
    this.desc = caption(this.root, '', 32, 760, hex('#D8E2FF'));
    this.rarityTag.horizontalAlign = Label.HorizontalAlign.LEFT;

    this.stage = makeNode('Stage', this.root);
    const glow = makeGraphics('Glow', this.stage);
    for (let i = 5; i >= 1; i--) {
      glow.fillColor = hex('#5FD3FF', 10 + i * 6);
      glow.circle(0, 150, 60 + i * 34);
      glow.fill();
    }

    // Upgrade panel: card progress + Upgrade (cost in coins).
    this.upgradePanel = makeNode('Upgrade', this.root, 300, 250);
    const ug = makeGraphics('Bg', this.upgradePanel);
    block(ug, 300, 250, Tones.slate, 18, 6);
    icon('cards', this.upgradePanel, 120).setPosition(0, 70);
    this.cardsBar = progressBar(this.upgradePanel, 240, 40, Kit.lime);
    this.cardsBar.node.setPosition(0, -6);
    this.cardsText = caption(this.upgradePanel, '', 28, 230);
    this.cardsText.node.setPosition(0, -6);
    this.upgradeBtn = textButton(this.group, this.upgradePanel, t('chars.upgrade'), 250, 74, Tones.lime, () => this.tryUpgrade());
    this.upgradeBtn.node.setPosition(0, -78);
    this.upgradeBtn.label.node.setPosition(0, 12);
    const cost = makeNode('Cost', this.upgradeBtn.face);
    cost.setPosition(0, -18);
    icon('coin', cost, 34).setPosition(-46, 0);
    this.upgradeCost = caption(cost, '', 24, 120, Kit.coin);
    this.upgradeCost.node.setPosition(12, 0);
    // Missing cards for coins (genre: finish a level without waiting for packs).
    this.cardsBtn = textButton(this.group, this.upgradePanel, '', 250, 74, Tones.amber, () => this.tryBuyCards());
    this.cardsBtn.node.setPosition(0, -178);
    this.cardsBtn.label.node.setPosition(0, 12);
    const cc = makeNode('Cost', this.cardsBtn.face);
    cc.setPosition(0, -18);
    icon('coin', cc, 34).setPosition(-46, 0);
    this.cardsCost = caption(cc, '', 24, 120, Kit.coin);
    this.cardsCost.node.setPosition(12, 0);

    this.selectBtn = textButton(this.group, this.root, t('chars.select'), 230, 74, Tones.amber, () => this.trySelect());
    this.lockedHint = caption(this.root, '', 28, 420, hex('#FFFFFF'));

    // Power panel with the four stat rows.
    this.panel = makeNode('Power', this.root, PANEL_W, 420);
    const pg = makeGraphics('Bg', this.panel);
    block(pg, PANEL_W, 420, { top: hex('#24384A'), mid: hex('#1A2A38'), low: hex('#101A23') }, 18, 6);
    icon('pwr', this.panel, 60).setPosition(-150, 165);
    this.power = caption(this.panel, '', 46, 300, Kit.amber);
    this.power.horizontalAlign = Label.HorizontalAlign.LEFT;
    this.power.node.getComponent(UITransform)!.setAnchorPoint(0, 0.5);
    this.power.node.setPosition(-110, 165);
    STATS.forEach((s, i) => {
      const n = makeNode('Row_' + s.key, this.panel);
      n.setPosition(0, 85 - i * 82);
      icon(s.icon, n, 70).setPosition(-PANEL_W / 2 + 54, -6);
      const name = caption(n, t(`stat.${s.key}`), 26, 220);
      name.node.setPosition(10, 20);
      const bar = progressBar(n, 260, 26, Kit.lime);
      bar.node.setPosition(10, -14);
      const value = caption(n, '', 30, 80, Kit.lime);
      value.node.setPosition(PANEL_W / 2 - 50, -14);
      this.rows.push({ node: n, bar, value });
    });

    this.coins = currencyPill(this.group, this.root, 'coin', Kit.coin, 260, 52, null);
    this.close = closeButton(this.group, this.root, () => this.onClose());

    // Roster strip.
    this.strip = makeNode('Strip', this.root);
    ROSTER.forEach((_, look) => this.cards.push(this.makeCard(look)));

    // Tabs (genre: the character and each accessory category).
    for (const key of ['char', ...ACC_CATEGORIES] as const) {
      const b = textButton(this.group, this.root, t(key === 'char' ? 'tab.characters' : `acc.cat.${key}`).toLocaleUpperCase(), 186, 58, Tones.slate, () => this.setTab(key));
      // Smaller caption: long category names must fit the tab.
      b.label.fontSize = Math.round(b.label.fontSize * 0.6);
      b.label.lineHeight = Math.round(b.label.fontSize * 1.1);
      this.tabs.push({ key, btn: b });
    }
    this.accStrip = makeNode('AccStrip', this.root);
    ACCESSORIES.forEach((def) => this.accCards.push(this.makeAccCard(def)));

    this.toast = caption(this.root, '', 40, 900, Kit.amber);
    setShown(this.toast.node, false);
  }

  private makeCard(look: number): Card {
    const btn = textButton(this.group, this.strip, '', CARD_W, CARD_H, Tones.slate, () => this.pick(look));
    const g = makeGraphics('Band', btn.face);
    g.fillColor = RARITY_COLOR[ROSTER[look].rarity];
    g.roundRect(-CARD_W / 2 + 6, -CARD_H / 2 + 6, CARD_W - 12, 40, 10);
    g.fill();
    const rar = caption(btn.face, t(`rarity.${ROSTER[look].rarity}`).toLocaleUpperCase(), 22, CARD_W - 20);
    rar.node.setPosition(0, -CARD_H / 2 + 26);
    const h = makeNode('Head', btn.face);
    h.setPosition(0, 26);
    h.setScale(1.45, 1.45);
    makeHead(h, Looks[look], 1);
    const dim = makeGraphics('Dim', btn.face);
    dim.fillColor = hex('#0B0D12', 150);
    dim.roundRect(-CARD_W / 2, -CARD_H / 2, CARD_W, CARD_H, 16);
    dim.fill();
    const lock = icon('lock', btn.face, 64);
    lock.setPosition(CARD_W / 2 - 34, CARD_H / 2 - 34);
    const star = icon('star', btn.face, 58);
    star.setPosition(-CARD_W / 2 + 28, CARD_H / 2 - 26);
    const lvl = caption(star, '1', 24, 40);
    lvl.node.setPosition(0, -2);
    const sel = makeGraphics('Sel', btn.node);
    sel.lineWidth = 7;
    sel.strokeColor = Kit.lime;
    sel.roundRect(-CARD_W / 2 - 9, -CARD_H / 2 - 9, CARD_W + 18, CARD_H + 18, 22);
    sel.stroke();
    return { btn, dim, lock, lvl, sel };
  }

  private makeAccCard(def: AccDef) {
    const btn = textButton(this.group, this.accStrip, '', CARD_W, CARD_H, Tones.slate, () => this.pickAcc(def.id));
    const g = makeGraphics('Band', btn.face);
    g.fillColor = RARITY_COLOR[def.rarity];
    g.roundRect(-CARD_W / 2 + 6, -CARD_H / 2 + 6, CARD_W - 12, 40, 10);
    g.fill();
    caption(btn.face, t(`rarity.${def.rarity}`).toLocaleUpperCase(), 22, CARD_W - 20).node.setPosition(0, -CARD_H / 2 + 26);
    const art = makeNode('Art', btn.face);
    art.setPosition(0, 22);
    if (def.cat === 'glasses') {
      const f = glassesFrame(def.n);
      if (f) {
        const sp = makeNode('G', art, 140, 140).addComponent(Sprite);
        sp.sizeMode = Sprite.SizeMode.CUSTOM;
        sp.trim = false;
        sp.spriteFrame = f;
      }
    } else {
      // Effect swatch: its colours as a little burst.
      const sw = makeGraphics('Swatch', art);
      const cs = def.cat === 'kit' ? [kitColor(def.n)!] : gearColors(def.cat === 'trail' ? 'trail' : def.cat === 'shoefx' ? 'shoefx' : 'celebrate', def.n);
      for (let i = 0; i < 9; i++) {
        const a = (i / 9) * Math.PI * 2;
        const r = i === 0 ? 0 : 34;
        sw.fillColor = Kit.outline;
        sw.circle(Math.cos(a) * r, Math.sin(a) * r, i === 0 ? 30 : 15);
        sw.fill();
        sw.fillColor = cs[i % cs.length];
        sw.circle(Math.cos(a) * r, Math.sin(a) * r, i === 0 ? 26 : 12);
        sw.fill();
      }
    }
    const prog = caption(btn.face, '', 22, CARD_W - 20);
    prog.node.setPosition(0, -38);
    const dim = makeGraphics('Dim', btn.face);
    dim.fillColor = hex('#0B0D12', 150);
    dim.roundRect(-CARD_W / 2, -CARD_H / 2, CARD_W, CARD_H, 16);
    dim.fill();
    const lock = icon('lock', btn.face, 56);
    lock.setPosition(CARD_W / 2 - 32, CARD_H / 2 - 32);
    const gate = caption(btn.face, '', 26, CARD_W - 20, Kit.amber);
    gate.node.setPosition(0, 20);
    const star = icon('star', btn.face, 54);
    star.setPosition(-CARD_W / 2 + 26, CARD_H / 2 - 24);
    const lvl = caption(star, '1', 22, 40);
    lvl.node.setPosition(0, -2);
    const sel = makeGraphics('Sel', btn.node);
    sel.lineWidth = 7;
    sel.strokeColor = Kit.lime;
    sel.roundRect(-CARD_W / 2 - 9, -CARD_H / 2 - 9, CARD_W + 18, CARD_H + 18, 22);
    sel.stroke();
    return { def, btn, dim, lock, gate, lvl, sel, prog };
  }

  private setTab(key: 'char' | AccCategory): void {
    this.tab = key;
    if (key !== 'char') {
      const p = this.profile;
      const worn = p ? wear(p)[key] : undefined;
      this.accId = worn ?? ACCESSORIES.find((a) => a.cat === key)!.id;
    }
    this.relayoutStrips();
    this.refresh();
  }

  private pickAcc(id: string): void {
    this.accId = id;
    this.refresh();
  }

  /** Tak / Çıkar for the selected accessory. */
  private toggleWear(): void {
    const p = this.profile;
    if (!p || this.tab === 'char') return;
    const worn = wear(p)[this.tab] === this.accId;
    equipAcc(p, this.tab, worn ? null : this.accId);
    this.refresh();
  }

  private lastFrame: Frame | null = null;

  /** Lays the accessory cards of the current tab out like the roster strip. */
  private relayoutStrips(): void {
    if (this.lastFrame) this.layout(this.lastFrame);
  }

  open(p: Profile): void {
    this.profile = p;
    this.look = p.look;
    this.refresh();
    this.show();
  }

  private pick(look: number): void {
    this.look = look;
    this.refresh();
  }

  private trySelect(): void {
    if (this.tab !== 'char') return this.toggleWear();
    const p = this.profile;
    if (!p || !selectChar(p, this.look)) return;
    this.refresh();
    popIn(this.selectBtn.face, 0, 0.8);
  }

  private tryBuyCards(): void {
    const p = this.profile;
    if (!p) return;
    if (this.tab !== 'char') {
      if (!buyMissingAccCards(p, this.accId)) return this.showToast(t('chars.needCoins'));
      this.refresh();
      return;
    }
    if (!buyMissingCards(p, this.look)) return this.showToast(t('chars.needCoins'));
    this.refresh();
    popIn(this.upgradePanel, 0, 0.9);
  }

  private tryUpgrade(): void {
    const p = this.profile;
    if (!p) return;
    if (this.tab !== 'char') {
      const w = canUpgradeAcc(p, this.accId);
      if (w === 'cards') return this.showToast(t('chars.needCards'));
      if (w === 'coins') return this.showToast(t('chars.needCoins'));
      if (!upgradeAcc(p, this.accId)) return;
      this.showToast(t('chars.levelUp'));
      this.refresh();
      return;
    }
    const why = canUpgrade(p, this.look);
    if (why === 'cards') return this.showToast(t('chars.needCards'));
    if (why === 'coins') return this.showToast(t('chars.needCoins'));
    if (!upgradeChar(p, this.look)) return;
    this.showToast(t('chars.levelUp'));
    this.refresh();
    popIn(this.panel, 0, 0.9);
  }

  private refresh(): void {
    const p = this.profile;
    if (!p) return;
    this.tabs.forEach((tb) => {
      tb.btn.node.setScale(tb.key === this.tab ? 1.06 : 1, tb.key === this.tab ? 1.06 : 1);
      tb.btn.label.color = tb.key === this.tab ? Kit.amber : hex('#FFFFFF');
    });
    setShown(this.strip, this.tab === 'char');
    setShown(this.accStrip, this.tab !== 'char');
    this.desc.string = '';
    if (this.tab !== 'char') return this.refreshAcc(p);
    this.figure?.setGlasses(this.wornGlasses(p));
    this.figure?.setKit(kitColor(this.wornKit(p)));
    const look = this.look;
    const def = ROSTER[look];
    const mine = owns(p, look);
    const lvl = charLevel(p, look);
    const st = statsFor(look, lvl);

    this.title.string = def.id.charAt(0).toLocaleUpperCase() + def.id.slice(1);
    this.sub.string = t('ui.level', { n: lvl });
    this.rarityTag.string = t(`rarity.${def.rarity}`).toLocaleUpperCase();
    this.rarityTag.color = RARITY_COLOR[def.rarity];
    this.power.string = `${t('chars.power')}: ${powerOf(st)}`;
    STATS.forEach((s, i) => {
      const v = st[s.key];
      // 85..125 % maps onto the bar.
      this.rows[i].bar.set((v - 80) / 45);
      this.rows[i].value.string = String(v);
    });

    if (this.figureLook !== look) {
      this.figure?.root.destroy();
      this.figure = makeCharacter(this.stage, Looks[look], 1, 'Figure');
      this.figure.root.setScale(2.7, 2.7);
      this.figureLook = look;
    }

    const c = p.chars[String(look)];
    const need = cardsToUpgrade(lvl);
    const max = lvl >= MAX_LEVEL;
    setShown(this.upgradePanel, mine);
    if (mine && c) {
      this.cardsBar.set(max ? 1 : c.cards / Math.max(1, need));
      this.cardsText.string = max ? t('chars.max') : `${c.cards}/${need}`;
      this.upgradeCost.string = max ? '-' : coinsToUpgrade(lvl).toLocaleString();
      this.upgradeBtn.enabled = !max;
      const miss = missingCards(p, look);
      setShown(this.cardsBtn.node, miss > 0);
      this.cardsBtn.label.string = t('pack.cards', { n: miss });
      this.cardsCost.string = missingCardsPrice(p, look).toLocaleString();
    }
    setShown(this.selectBtn.node, mine);
    this.selectBtn.label.string = p.look === look ? t('chars.selected') : t('chars.select');
    setShown(this.lockedHint.node, !mine);
    this.lockedHint.string = `${t('chars.locked')} · ${t('chars.unlockHint')}`;
    this.coins.value.string = p.coins.toLocaleString();

    this.cards.forEach((card, i) => {
      const own = owns(p, i);
      setShown(card.dim.node, !own);
      setShown(card.lock, !own);
      setShown(card.lvl.node.parent!, own);
      card.lvl.string = String(charLevel(p, i));
      setShown(card.sel.node, i === look);
    });
  }

  private wornKit(p: Profile): number {
    const id = wear(p).kit;
    return id ? Number(id.split('.')[1]) || 0 : 0;
  }

  private wornGlasses(p: Profile): number {
    const id = wear(p).glasses;
    return id ? Number(id.split('.')[1]) || 0 : 0;
  }

  /** The accessory view: same panels, filled from the selected item. */
  private refreshAcc(p: Profile): void {
    const cat = this.tab as AccCategory;
    const def = ACCESSORIES.find((a) => a.id === this.accId)!;
    const own = accs(p)[def.id];
    const open = p.level >= def.gate;
    const lvl = own?.lvl ?? 1;
    this.title.string = `${t(`acc.cat.${cat}`)} · ${t(`acc.${def.id}`)}`;
    this.sub.string = own ? t('ui.level', { n: lvl }) : open ? t('acc.notOwned') : t('acc.gate', { n: def.gate });
    this.rarityTag.string = t(`rarity.${def.rarity}`).toLocaleUpperCase();
    this.rarityTag.color = RARITY_COLOR[def.rarity];
    // Right panel: your selected character with all accessory bonuses.
    const st = withBonus(statsFor(p.look, charLevel(p, p.look)), accStats(p));
    const stat = ACC_STAT[cat];
    this.power.string = `${t(`stat.${stat}`)} +${accBonus(def, lvl)}`;
    this.desc.string = `${t(`acc.desc.${cat}`)} · ${t(`stat.${stat}`)} +${accBonus(def, lvl)} (${t('acc.bestRule')})`;
    STATS.forEach((s, i) => {
      const v = st[s.key];
      this.rows[i].bar.set((v - 80) / 55);
      this.rows[i].value.string = String(v);
    });
    // Preview: the selected glasses on the figure (effects keep what you wear).
    if (this.figureLook !== p.look) {
      this.figure?.root.destroy();
      this.figure = makeCharacter(this.stage, Looks[p.look], 1, 'Figure');
      this.figure.root.setScale(2.7, 2.7);
      this.figureLook = p.look;
    }
    this.figure?.setGlasses(cat === 'glasses' ? def.n : this.wornGlasses(p));
    this.figure?.setKit(kitColor(cat === 'kit' ? def.n : this.wornKit(p)));
    setShown(this.upgradePanel, !!own);
    if (own) {
      const max = own.lvl >= ACC_MAX_LEVEL;
      const need = accCards(own.lvl);
      this.cardsBar.set(max ? 1 : own.cards / Math.max(1, need));
      this.cardsText.string = max ? t('chars.max') : `${own.cards}/${need}`;
      this.upgradeCost.string = max ? '-' : accCoins(own.lvl).toLocaleString();
      this.upgradeBtn.enabled = !max;
      const miss = missingAccCards(p, def.id);
      setShown(this.cardsBtn.node, miss > 0);
      this.cardsBtn.label.string = t('pack.cards', { n: miss });
      this.cardsCost.string = missingAccPrice(p, def.id).toLocaleString();
    }
    setShown(this.selectBtn.node, !!own);
    const worn = wear(p)[cat] === def.id;
    this.selectBtn.label.string = worn ? t('acc.remove') : t('acc.wear');
    setShown(this.lockedHint.node, !own);
    this.lockedHint.string = open ? t('acc.earnHint') : t('acc.gate', { n: def.gate });
    this.coins.value.string = p.coins.toLocaleString();
    for (const c of this.accCards) {
      const inCat = c.def.cat === cat;
      setShown(c.btn.node, inCat);
      if (!inCat) continue;
      const o = accs(p)[c.def.id];
      const unlocked = p.level >= c.def.gate;
      setShown(c.dim.node, !o);
      setShown(c.lock, !unlocked);
      setShown(c.gate.node, !unlocked);
      c.gate.string = t('acc.gateShort', { n: c.def.gate });
      setShown(c.lvl.node.parent!, !!o);
      c.lvl.string = String(o?.lvl ?? 1);
      c.prog.string = o ? (o.lvl >= ACC_MAX_LEVEL ? t('chars.max') : `${o.cards}/${accCards(o.lvl)}`) : '';
      setShown(c.sel.node, c.def.id === def.id);
    }
  }

  private showToast(msg: string): void {
    this.toast.string = msg;
    setShown(this.toast.node, true);
    popIn(this.toast.node, 0, 0.7);
    this.toastT = 1.4;
  }
  private toastT = 0;

  update(dt: number): void {
    this.time += dt;
    if (this.toastT > 0) {
      this.toastT -= dt;
      if (this.toastT <= 0) setShown(this.toast.node, false);
    }
    const f = this.figure;
    if (!f) return;
    const k = Math.sin(this.time * 2.2);
    f.root.setScale(2.7 + k * 0.03, 2.7 - k * 0.03);
    f.head.setPosition(0, HEAD_OY / FP + Math.sin(this.time * 2.2 + 0.6) * 2.5);
  }

  layout(fr: Frame): void {
    this.lastFrame = fr;
    const { w, h } = fr;
    if (this.painted) {
      const s = Math.max(w / 2048, h / 1152);
      this.painted.getComponent(UITransform)!.setContentSize(2048 * s, 1152 * s);
    }
    this.shade.clear();
    this.shade.fillColor = hex('#06121C', 170);
    this.shade.rect(-w / 2, -h / 2, w, h);
    this.shade.fill();

    const k = Math.min(1, (fr.right - fr.left) / 2150, (fr.top - fr.bottom) / 1000);
    const L = fr.left;
    const R = fr.right;

    // Title block (top-left).
    for (const [l, y] of [
      [this.title, 54],
      [this.sub, 122],
      [this.rarityTag, 170],
      [this.desc, 214],
    ] as const) {
      l.node.setScale(k, k);
      const tw = l.node.getComponent(UITransform)!;
      tw.setAnchorPoint(0, 0.5);
      l.node.setPosition(L + 24 * k, fr.top - y * k);
    }
    this.close.node.setScale(k, k);
    this.close.node.setPosition(R - 50 * k, fr.top - 54 * k);
    this.coins.node.setScale(k, k);
    this.coins.node.setPosition(R - (150 + 260 / 2 + 20) * k, fr.top - 54 * k);

    // Roster strip along the bottom, centred; scales to fit.
    const n = this.cards.length;
    const gap = 22;
    const total = n * CARD_W + (n - 1) * gap;
    const sk = Math.min(k, (R - L - 40) / total);
    this.strip.setScale(sk, sk);
    this.strip.setPosition(0, fr.bottom + (CARD_H / 2 + 30) * sk);
    this.cards.forEach((c, i) => c.btn.node.setPosition(-total / 2 + CARD_W / 2 + i * (CARD_W + gap), 0));
    // Accessory strip: the current category's items, same card size.
    const items = this.accCards.filter((c) => this.tab !== 'char' && c.def.cat === this.tab);
    const an = Math.max(1, items.length);
    const atotal = an * CARD_W + (an - 1) * gap;
    const ak = Math.min(k, (R - L - 40) / atotal);
    this.accStrip.setScale(ak, ak);
    this.accStrip.setPosition(0, fr.bottom + (CARD_H / 2 + 30) * ak);
    items.forEach((c, i) => c.btn.node.setPosition(-atotal / 2 + CARD_W / 2 + i * (CARD_W + gap), 0));
    // Tabs just above the strip.
    const shownK = this.tab === 'char' ? sk : ak;
    // Strip top incl. selection ring and the star/lock badges, then a clear gap.
    const tabY = fr.bottom + (CARD_H + 30 + 14) * shownK + 72 * k;
    this.tabs.forEach((tb, i) => {
      tb.btn.node.setScale(k * (tb.key === this.tab ? 1.06 : 1), k * (tb.key === this.tab ? 1.06 : 1));
      tb.btn.node.setPosition((i - (this.tabs.length - 1) / 2) * 310 * k, tabY);
    });

    // Middle band: upgrade panel left, figure centre, power panel right.
    const midTop = fr.top - 200 * k;
    const midBot = tabY + 66 * k;
    const midY = (midTop + midBot) / 2;
    this.upgradePanel.setScale(k, k);
    this.upgradePanel.setPosition(L + (150 + 40) * k, midY);
    this.panel.setScale(k, k);
    this.panel.setPosition(R - (PANEL_W / 2 + 30) * k, midY);
    const cx = (L + 380 * k + (R - (PANEL_W + 60) * k)) / 2;
    this.stage.setScale(k, k);
    this.stage.setPosition(cx, midBot + 70 * k);
    this.selectBtn.node.setScale(k, k);
    this.selectBtn.node.setPosition(cx, midBot + 20 * k);
    this.lockedHint.node.setScale(k, k);
    this.lockedHint.node.setPosition(cx, midBot + 20 * k);
    this.toast.node.setPosition(cx, midY);
  }
}

/** Red round close button with a white X. */
export function closeButton(group: Screen['group'], parent: Node, onTap: () => void, d = 84): UiButton {
  const node = makeNode('Close', parent, d, d);
  const g = makeGraphics('Ring', node);
  const r = d / 2;
  g.fillColor = Kit.outline;
  g.circle(0, -3, r + 4);
  g.fill();
  g.fillColor = hex('#A3121F');
  g.circle(0, -3, r);
  g.fill();
  const face = makeNode('Face', node, d, d);
  const f = makeGraphics('Face', face);
  f.fillColor = hex('#E8283C');
  f.circle(0, 0, r - 2);
  f.fill();
  f.fillColor = hex('#FF6B78');
  f.circle(0, r * 0.2, r * 0.7);
  f.fill();
  f.fillColor = hex('#E8283C');
  f.circle(0, 0, r * 0.62);
  f.fill();
  const a = r * 0.42;
  const tk = r * 0.15;
  for (const [ow, col] of [
    [6, Kit.outline],
    [0, Color.WHITE],
  ] as const) {
    f.lineWidth = tk * 2 + ow;
    f.strokeColor = col;
    f.moveTo(-a, -a);
    f.lineTo(a, a);
    f.moveTo(-a, a);
    f.lineTo(a, -a);
    f.stroke();
  }
  const l = makeNode('NoLabel', face).addComponent(Label);
  l.string = '';
  return group.add({ node, face, label: l, w: d, h: d, onTap, enabled: true });
}
