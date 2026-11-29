import { Graphics, Label, Node, UITransform, Vec3, tween } from 'cc';
import { t } from '../../i18n/i18n';
import { COIN_BUNDLES, PACKS, type PackResult, packOdds, pct } from '../../meta/economy';
import { ROSTER, cardsToUpgrade } from '../../sim/roster';
import { Looks, makeHead } from '../character';
import { type IconName, backdrop, hex, icon, makeGraphics, makeNode, setShown } from '../draw';
import { type Profile, buyCardBundle, buyCoins, buyPack, charLevel, owns } from '../profile';
import { CARD_SHOP } from '../../meta/economy';
import { RARITY_COLOR, closeButton } from './CharactersScreen';
import { type BuyResult, PRODUCTS, type ProductId } from '../../platform/store';
import { sound } from '../audio';
import { type Frame, Screen, popIn } from './screen';
import { Kit, Tones, block, caption, currencyPill, textButton } from './kit';
import { type UiButton, progressBar } from './widgets';

type Tab = 'packs' | 'cards' | 'coins' | 'gems';
const CARD_W = 300;
const CARD_H = 440;
/** Gem bundles for real money (Play products). */
const GEM_BUNDLES: { gems: number; id: ProductId }[] = [
  { gems: 80, id: PRODUCTS.gems80 },
  { gems: 500, id: PRODUCTS.gems500 },
  { gems: 1200, id: PRODUCTS.gems1200 },
];

interface Offer {
  btn: UiButton;
  root: Node;
}

/**
 * Market (genre layout): tabs for card packs, coins (paid with gems) and gems
 * (real money, later). Buying a pack opens it right away (PackOpening).
 */
export class ShopScreen extends Screen {
  private readonly painted: Node | null;
  private readonly shade: Graphics;
  private readonly title: Label;
  private readonly coins: { node: Node; value: Label; width: number };
  private readonly gems: { node: Node; value: Label; width: number };
  private readonly close: UiButton;
  private readonly tabs: Record<Tab, UiButton>;
  private readonly pages: Record<Tab, Node>;
  private readonly offers: Record<Tab, Offer[]> = { packs: [], cards: [], coins: [], gems: [] };
  private readonly toast: Label;
  private toastT = 0;
  private tab: Tab = 'packs';
  private profile: Profile | null = null;

  private readonly gemPrices: Label[] = [];
  /** Drop odds of every pack (shown before buying, store rule). */
  private readonly odds: Node;
  private readonly oddsDim: Graphics;

  constructor(
    parent: Node,
    private readonly onClose: () => void,
    private readonly onOpened: (r: PackResult, newLooks: number[], packId: number) => void,
    private readonly store: { price(id: ProductId): string; buy(id: ProductId): Promise<BuyResult> },
  ) {
    super('Shop', parent);
    this.painted = backdrop('lobbyblur', this.root);
    this.shade = makeGraphics('Shade', this.root);
    this.title = caption(this.root, t('tab.shop').toLocaleUpperCase(), 64, 500, Kit.amber);
    this.coins = currencyPill(this.group, this.root, 'coin', Kit.coin, 260, 52, null);
    this.gems = currencyPill(this.group, this.root, 'gem', Kit.gem, 220, 52, null);
    this.close = closeButton(this.group, this.root, () => this.onClose());

    const tab = (k: Tab, key: string) => textButton(this.group, this.root, t(key).toLocaleUpperCase(), 210, 66, Tones.slate, () => this.setTab(k));
    this.tabs = { packs: tab('packs', 'shop.packs'), cards: tab('cards', 'shop.cards'), coins: tab('coins', 'shop.coins'), gems: tab('gems', 'shop.gems') };
    this.pages = { packs: makeNode('Packs', this.root), cards: makeNode('Cards', this.root), coins: makeNode('Coins', this.root), gems: makeNode('Gems', this.root) };

    PACKS.forEach((p) => {
      const o = this.offer('packs', `pack${p.id}` as IconName, t(`pack.${p.id}`), `${t('pack.info', { n: p.drops })}`, p.currency === 'coins' ? 'coin' : 'gem', p.price, () =>
        this.buy(p.id),
      );
      const band = makeGraphics('Band', o.btn.face);
      band.fillColor = RARITY_COLOR[p.guarantee];
      band.roundRect(-CARD_W / 2 + 8, CARD_H / 2 - 52, CARD_W - 16, 44, 12);
      band.fill();
      band.node.setSiblingIndex(1);
    });
    const oddsBtn = textButton(this.group, this.pages.packs, t('shop.odds'), 380, 64, Tones.slate, () => this.showOdds(true));
    oddsBtn.node.setPosition(0, -CARD_H / 2 - 64);
    this.odds = makeNode('Odds', this.root);
    this.oddsDim = makeGraphics('Dim', this.odds);
    this.buildOdds();
    setShown(this.odds, false);
    // Character cards for coins: every character, priced by rarity (unlocks new ones).
    ROSTER.forEach((def, look) => {
      const offer = CARD_SHOP[def.rarity];
      const btn = textButton(this.group, this.pages.cards, '', CARD_W, CARD_H, Tones.slate, () => this.buyCards(look));
      const band = makeGraphics('Band', btn.face);
      band.fillColor = RARITY_COLOR[def.rarity];
      band.roundRect(-CARD_W / 2 + 8, CARD_H / 2 - 52, CARD_W - 16, 44, 12);
      band.fill();
      caption(btn.face, (def.id.charAt(0).toLocaleUpperCase() + def.id.slice(1)).toLocaleUpperCase(), 32, CARD_W - 30).node.setPosition(0, CARD_H / 2 - 30);
      const h = makeNode('Head', btn.face);
      h.setPosition(0, 50);
      h.setScale(2.2, 2.2);
      makeHead(h, Looks[look], 1);
      caption(btn.face, t('pack.cards', { n: offer.cards }), 34, CARD_W - 30, Kit.lime).node.setPosition(0, -100);
      const tag = makeNode('Price', btn.face, CARD_W - 40, 70);
      tag.setPosition(0, -CARD_H / 2 + 52);
      block(makeGraphics('Bg', tag), CARD_W - 40, 66, Tones.lime, 14, 5);
      icon('coin', tag, 58).setPosition(-60, 2);
      caption(tag, offer.price.toLocaleString(), 36, 160).node.setPosition(30, 0);
      this.offers.cards.push({ btn, root: btn.node });
    });
    COIN_BUNDLES.forEach((b, i) => this.offer('coins', 'coins', b.coins.toLocaleString(), '', 'gem', b.gems, () => this.buyCoins(i)));
    GEM_BUNDLES.forEach((g) => {
      const o = this.offer('gems', 'gems', g.gems.toLocaleString(), '', null, 0, () => void this.buyGems(g.id));
      const tag = o.btn.face.getChildByName('Price')!;
      this.gemPrices.push(tag.getComponentInChildren(Label)!);
    });

    this.toast = caption(this.root, '', 44, 900, Kit.amber);
    setShown(this.toast.node, false);
    this.setTab('packs');
  }

  /** Odds table: one row per pack, tap anywhere to close. */
  private buildOdds(): void {
    const W = 1560;
    const H = 820;
    const box = textButton(this.group, this.odds, '', W, H, Tones.slate, () => this.showOdds(false));
    const face = box.face;
    caption(face, t('odds.title').toLocaleUpperCase(), 52, W - 80, Kit.amber).node.setPosition(0, H / 2 - 60);
    PACKS.forEach((p, i) => {
      const o = packOdds(p);
      const y = H / 2 - 160 - i * 150;
      const name = caption(face, t(`pack.${p.id}`).toLocaleUpperCase(), 36, 420, RARITY_COLOR[p.guarantee]);
      name.node.setPosition(0, y + 24);
      const per = o.perCard.map((x, r) => `${t(`rarity.${r}`)} ${pct(x)}`).join('  ·  ');
      const l1 = caption(face, `${t('odds.perCard', { n: p.drops })}: ${per}`, 28, W - 120);
      l1.node.setPosition(0, y - 22);
      const l2 = caption(face, `${t('odds.guarantee', { r: t(`rarity.${p.guarantee}`) })}  ·  ${t('odds.legendary', { p: pct(o.legendary) })}`, 26, W - 120, hex('#D8E2FF'));
      l2.node.setPosition(0, y - 60);
    });
    caption(face, t('odds.note'), 24, W - 100, hex('#AFC0E0')).node.setPosition(0, -H / 2 + 44);
  }

  private showOdds(v: boolean): void {
    setShown(this.odds, v);
    if (v) popIn(this.odds, 0, 0.9);
  }

  /** One shop card: art, name, info, price button. */
  private offer(tab: Tab, art: IconName, name: string, info: string, cur: IconName | null, price: number, onBuy: () => void): Offer {
    const btn = textButton(this.group, this.pages[tab], '', CARD_W, CARD_H, Tones.slate, onBuy);
    icon(art, btn.face, 250).setPosition(0, 50);
    const nm = caption(btn.face, name.toLocaleUpperCase(), 34, CARD_W - 30);
    nm.node.setPosition(0, CARD_H / 2 - 30);
    if (info) {
      const inf = caption(btn.face, info, 24, CARD_W - 30, hex('#D8E2FF'));
      inf.node.setPosition(0, -100);
    }
    // Price tag (lime): currency icon + amount, or "soon".
    const tag = makeNode('Price', btn.face, CARD_W - 40, 70);
    tag.setPosition(0, -CARD_H / 2 + 52);
    block(makeGraphics('Bg', tag), CARD_W - 40, 66, Tones.lime, 14, 5);
    if (cur) {
      icon(cur, tag, 58).setPosition(-60, 2);
      caption(tag, price.toLocaleString(), 36, 160).node.setPosition(30, 0);
    } else {
      caption(tag, t('ui.soon'), 30, CARD_W - 60);
    }
    const o = { btn, root: btn.node };
    this.offers[tab].push(o);
    return o;
  }

  open(p: Profile): void {
    this.profile = p;
    this.showOdds(false);
    this.refresh();
    this.show();
    this.offers[this.tab].forEach((o, i) => popIn(o.btn.face, i * 0.05, 0.7));
  }

  /** Layout scale of the tab row (the selected tab is a little bigger). */
  private tabK = 1;

  private paintTabs(): void {
    for (const key of Object.keys(this.tabs) as Tab[]) {
      const s = (key === this.tab ? 1.08 : 1) * this.tabK;
      this.tabs[key].node.setScale(s, s);
    }
  }

  private setTab(k: Tab): void {
    this.tab = k;
    if (this.odds) this.showOdds(false);
    this.paintTabs();
    for (const key of Object.keys(this.pages) as Tab[]) {
      setShown(this.pages[key], key === k);
      this.tabs[key].label.color = key === k ? Kit.amber : hex('#FFFFFF');
    }
    if (this.visible) this.offers[k].forEach((o, i) => popIn(o.btn.face, i * 0.05, 0.8));
  }

  private buy(packId: number): void {
    const p = this.profile;
    if (!p) return;
    const before = new Set(ROSTER.map((_, i) => i).filter((i) => owns(p, i)));
    const r = buyPack(p, packId);
    if (!r.ok) return this.showToast(t('shop.notEnough'));
    this.refresh();
    const fresh = r.pack.drops.map((d) => d.look).filter((l) => !before.has(l));
    this.onOpened(r.pack, fresh, packId);
  }

  private async buyGems(id: ProductId): Promise<void> {
    const r = await this.store.buy(id);
    if (r === 'ok') {
      this.refresh();
      popIn(this.gems.node, 0, 0.8);
    } else if (r === 'error') this.showToast(t('offer.error'));
    else if (r === 'pending') this.showToast(t('offer.pending'));
  }

  private buyCards(look: number): void {
    const p = this.profile;
    if (!p) return;
    const isNew = !owns(p, look);
    if (!buyCardBundle(p, look)) return this.showToast(t('shop.notEnough'));
    sound?.play('card');
    this.refresh();
    this.showToast(isNew ? t('pack.new') : t('pack.cards', { n: CARD_SHOP[ROSTER[look].rarity].cards }));
  }

  private buyCoins(i: number): void {
    const p = this.profile;
    if (!p) return;
    if (!buyCoins(p, i)) return this.showToast(t('shop.notEnough'));
    this.refresh();
    popIn(this.coins.node, 0, 0.8);
  }

  refresh(): void {
    const p = this.profile;
    if (!p) return;
    this.coins.value.string = p.coins.toLocaleString();
    this.gems.value.string = p.gems.toLocaleString();
    GEM_BUNDLES.forEach((g, i) => (this.gemPrices[i].string = this.store.price(g.id) || t('offer.loading')));
  }

  private showToast(msg: string): void {
    this.toast.string = msg;
    setShown(this.toast.node, true);
    popIn(this.toast.node, 0, 0.7);
    this.toastT = 1.4;
  }

  update(dt: number): void {
    if (this.toastT > 0) {
      this.toastT -= dt;
      if (this.toastT <= 0) setShown(this.toast.node, false);
    }
  }

  layout(f: Frame): void {
    const { w, h } = f;
    if (this.painted) {
      const s = Math.max(w / 2048, h / 1152);
      this.painted.getComponent(UITransform)!.setContentSize(2048 * s, 1152 * s);
    }
    this.shade.clear();
    this.shade.fillColor = hex('#06121C', 170);
    this.shade.rect(-w / 2, -h / 2, w, h);
    this.shade.fill();
    const k = Math.min(1, (f.right - f.left) / 2000, (f.top - f.bottom) / 1000);
    this.title.node.setScale(k, k);
    this.title.node.getComponent(UITransform)!.setAnchorPoint(0, 0.5);
    this.title.node.setPosition(f.left + 24 * k, f.top - 54 * k);
    this.close.node.setScale(k, k);
    this.close.node.setPosition(f.right - 50 * k, f.top - 54 * k);
    this.gems.node.setScale(k, k);
    this.gems.node.setPosition(f.right - (110 + 110 + 30) * k, f.top - 54 * k);
    this.coins.node.setScale(k, k);
    this.coins.node.setPosition(f.right - (110 + 220 + 70 + 130 + 30) * k, f.top - 54 * k);
    const tabs = Object.values(this.tabs);
    tabs.forEach((b, i) => {
      b.node.setPosition((i - (tabs.length - 1) / 2) * 250 * k, f.top - 150 * k);
    });
    this.tabK = k;
    this.paintTabs();
    const cy = (f.top - 200 * k + f.bottom) / 2;
    for (const tab of Object.keys(this.pages) as Tab[]) {
      const list = this.offers[tab];
      const gap = 34;
      const cols = tab === 'cards' ? 4 : list.length;
      const rows = Math.ceil(list.length / cols);
      const total = cols * CARD_W + (cols - 1) * gap;
      const height = rows * CARD_H + (rows - 1) * gap;
      const s = Math.min(k, (f.right - f.left - 40) / total, (f.top - f.bottom - 230 * k) / (height + 80));
      this.pages[tab].setScale(s, s);
      this.pages[tab].setPosition(0, cy - 10 * k);
      list.forEach((o, i) => {
        const c = i % cols;
        const r = Math.floor(i / cols);
        o.root.setPosition(-total / 2 + CARD_W / 2 + c * (CARD_W + gap), height / 2 - CARD_H / 2 - r * (CARD_H + gap));
      });
    }
    this.toast.node.setPosition(0, 0);
    this.oddsDim.clear();
    this.oddsDim.fillColor = hex('#000000', 150);
    this.oddsDim.rect(-w, -h, w * 2, h * 2);
    this.oddsDim.fill();
    const ok = Math.min(k, (f.right - f.left - 40) / 1560, (f.top - f.bottom - 40) / 820);
    const box = this.odds.children[1];
    if (box) box.setScale(ok, ok);
  }
}

/**
 * Pack opening: the pack shakes and bursts, then each character card is
 * revealed (tap to continue), finally the coins. Shows progress toward the
 * next level and a NEW badge for characters unlocked by this pack.
 */
export class PackOpenScreen extends Screen {
  private readonly dim: Graphics;
  private readonly pack: Node;
  private packArt: Node | null = null;
  private readonly holder: Node;
  private readonly card: Node;
  private readonly cardHead: Node;
  private readonly cardBand: Graphics;
  private readonly cardRarity: Label;
  private readonly cardName: Label;
  private readonly cardCount: Label;
  private readonly cardBar: { node: Node; set: (t: number) => void };
  private readonly cardBarText: Label;
  private readonly newBadge: Node;
  private readonly coinsNode: Node;
  private readonly coinsText: Label;
  private readonly next: UiButton;
  private readonly left: Label;
  private result: PackResult | null = null;
  private fresh: number[] = [];
  private profile: Profile | null = null;
  private idx = -1;

  constructor(parent: Node, private readonly onDone: () => void) {
    super('PackOpen', parent);
    this.dim = makeGraphics('Dim', this.root);
    this.pack = makeNode('Pack', this.root);

    this.holder = makeNode('CardHolder', this.root);
    this.card = makeNode('Card', this.holder, 420, 560);
    const cg = makeGraphics('Bg', this.card);
    block(cg, 420, 560, { top: hex('#2C3E57'), mid: hex('#1F2E44'), low: hex('#121B29') }, 26, 8);
    this.cardBand = makeGraphics('Band', this.card);
    this.cardRarity = caption(this.card, '', 32, 380);
    this.cardRarity.node.setPosition(0, -232);
    this.cardHead = makeNode('Head', this.card);
    this.cardHead.setPosition(0, 70);
    this.cardHead.setScale(3.1, 3.1);
    this.cardName = caption(this.card, '', 52, 380, Kit.amber);
    this.cardName.node.setPosition(0, 236);
    this.cardCount = caption(this.card, '', 60, 380, Kit.lime);
    this.cardCount.node.setPosition(0, -86);
    this.cardBar = progressBar(this.card, 320, 36, Kit.lime);
    this.cardBar.node.setPosition(0, -150);
    this.cardBarText = caption(this.card, '', 26, 300);
    this.cardBarText.node.setPosition(0, -150);
    this.newBadge = makeNode('New', this.card);
    this.newBadge.setPosition(150, 240);
    this.newBadge.angle = -14;
    block(makeGraphics('Bg', this.newBadge), 150, 64, { top: hex('#FF7A86'), mid: hex('#E8283C'), low: hex('#9B1020') }, 14, 5);
    caption(this.newBadge, t('pack.new'), 34, 140);

    this.coinsNode = makeNode('Coins', this.root);
    icon('coins', this.coinsNode, 320).setPosition(0, 60);
    this.coinsText = caption(this.coinsNode, '', 80, 500, Kit.coin);
    this.coinsText.node.setPosition(0, -140);

    this.left = caption(this.root, '', 30, 300, hex('#D8E2FF'));
    this.next = textButton(this.group, this.root, t('btn.continue'), 300, 90, Tones.lime, () => this.advance());
  }

  open(p: Profile, r: PackResult, fresh: number[], packId: number): void {
    this.profile = p;
    this.result = r;
    this.fresh = fresh;
    this.idx = -1;
    this.packArt?.destroy();
    this.packArt = icon(`pack${packId}` as IconName, this.pack, 420);
    setShown(this.pack, true);
    setShown(this.card, false);
    setShown(this.coinsNode, false);
    setShown(this.next.node, false);
    this.left.string = '';
    this.show();
    // Shake, swell, burst.
    const n = this.pack;
    n.setScale(0.6, 0.6, 1);
    n.angle = 0;
    tween(n)
      .to(0.25, { scale: new Vec3(1, 1, 1) }, { easing: 'backOut' })
      .to(0.06, { angle: -8 })
      .to(0.06, { angle: 8 })
      .to(0.06, { angle: -10 })
      .to(0.06, { angle: 10 })
      .to(0.06, { angle: 0 })
      .to(0.18, { scale: new Vec3(1.35, 1.35, 1) }, { easing: 'quadIn' })
      .call(() => {
        sound?.play('pack');
        setShown(this.pack, false);
        setShown(this.next.node, true);
        this.advance();
      })
      .start();
  }

  private advance(): void {
    const r = this.result;
    const p = this.profile;
    if (!r || !p) return;
    this.idx++;
    if (this.idx < r.drops.length) {
      const d = r.drops[this.idx];
      const def = ROSTER[d.look];
      this.cardHead.removeAllChildren();
      makeHead(this.cardHead, Looks[d.look], 1);
      this.cardBand.clear();
      this.cardBand.fillColor = RARITY_COLOR[def.rarity];
      this.cardBand.roundRect(-196, -262, 392, 60, 14);
      this.cardBand.fill();
      this.cardRarity.string = t(`rarity.${def.rarity}`).toLocaleUpperCase();
      this.cardName.string = def.id.charAt(0).toLocaleUpperCase() + def.id.slice(1);
      this.cardCount.string = t('pack.cards', { n: d.cards });
      const lvl = charLevel(p, d.look);
      const have = p.chars[String(d.look)]?.cards ?? 0;
      const need = cardsToUpgrade(lvl);
      this.cardBar.set(need > 0 ? have / need : 1);
      this.cardBarText.string = need > 0 ? `${have}/${need}` : t('chars.max');
      setShown(this.newBadge, this.fresh.includes(d.look));
      setShown(this.cardBar.node, true);
      setShown(this.card, true);
      setShown(this.coinsNode, false);
      this.left.string = `${this.idx + 1}/${r.drops.length + r.powers.length}`;
      sound?.play('card');
      const c = this.card;
      c.setScale(0.2, 0.2, 1);
      c.angle = -20;
      tween(c).to(0.32, { scale: new Vec3(1, 1, 1), angle: 0 }, { easing: 'backOut' }).start();
      if (this.fresh.includes(d.look)) popIn(this.newBadge, 0.3, 0.3);
    } else if (this.idx < r.drops.length + r.powers.length) {
      // Super power copies: same card, power art instead of a face.
      const w = r.powers[this.idx - r.drops.length];
      this.cardHead.removeAllChildren();
      const art = icon(('pw' + w.id) as IconName, this.cardHead, 70);
      art.setPosition(0, -4);
      this.cardBand.clear();
      this.cardBand.fillColor = hex('#8A3BE0');
      this.cardBand.roundRect(-196, -262, 392, 60, 14);
      this.cardBand.fill();
      this.cardRarity.string = t('tab.powers').toLocaleUpperCase();
      this.cardName.string = t(`power.${w.id}`);
      this.cardCount.string = `+${w.n}`;
      setShown(this.cardBar.node, false);
      setShown(this.newBadge, false);
      setShown(this.card, true);
      setShown(this.coinsNode, false);
      this.left.string = `${this.idx + 1}/${r.drops.length + r.powers.length}`;
      const c = this.card;
      c.setScale(0.2, 0.2, 1);
      c.angle = -20;
      tween(c).to(0.32, { scale: new Vec3(1, 1, 1), angle: 0 }, { easing: 'backOut' }).start();
    } else if (this.idx === r.drops.length + r.powers.length) {
      setShown(this.card, false);
      setShown(this.coinsNode, true);
      this.coinsText.string = `+${r.coins.toLocaleString()}`;
      this.left.string = '';
      this.next.label.string = t('btn.collect');
      sound?.play('reward');
      popIn(this.coinsNode, 0, 0.4);
    } else {
      this.next.label.string = t('btn.continue');
      this.onDone();
    }
  }

  layout(f: Frame): void {
    const { w, h } = f;
    this.dim.clear();
    this.dim.fillColor = hex('#05070B', 235);
    this.dim.rect(-w / 2, -h / 2, w, h);
    this.dim.fill();
    // Light rays behind the reveal.
    this.dim.fillColor = hex('#FFD23F', 26);
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const b = a + 0.16;
      this.dim.moveTo(0, 40);
      this.dim.lineTo(Math.cos(a) * w, 40 + Math.sin(a) * w);
      this.dim.lineTo(Math.cos(b) * w, 40 + Math.sin(b) * w);
      this.dim.close();
    }
    this.dim.fill();
    const k = Math.min(1, (f.top - f.bottom) / 900);
    for (const n of [this.pack, this.holder, this.coinsNode]) n.setPosition(0, 50 * k);
    this.holder.setScale(k, k);
    this.left.node.setPosition(0, f.top - 50 * k);
    this.next.node.setScale(k, k);
    this.next.node.setPosition(0, f.bottom + 70 * k);
  }
}
