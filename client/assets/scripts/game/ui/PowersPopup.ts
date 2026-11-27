import { Graphics, Label, Node } from 'cc';
import { t } from '../../i18n/i18n';
import { POWER_BUNDLES } from '../../meta/economy';
import { POWER_IDS } from '../../sim/powers';
import { type IconName, hex, icon, makeGraphics, makeNode, setShown } from '../draw';
import { buyPower, equipPower, powerCount, powers } from '../profile';
import { Popup, type PopupHost } from './DailyPopups';
import { Kit, Tones, block, caption, textButton } from './kit';
import type { UiButton } from './widgets';

const CW = 230;
const CH = 300;

interface Card {
  id: number;
  count: Label;
  sel: Graphics;
  dim: Graphics;
}

/**
 * Super powers (genre layout): the two equipped slots on top, every power
 * below with its copies; tap a power to equip it into the chosen slot, buy
 * more copies with coins. Copies are spent when a power is fired in a match.
 */
export class PowersPopup extends Popup {
  private readonly slots: { art: Node; name: Label; stock: Label; frame: Graphics }[] = [];
  private readonly cards: Card[] = [];
  private readonly buyBtns: UiButton[] = [];
  private readonly desc: Label;
  private readonly stock: Label;
  private slot: 0 | 1 = 0;
  private picked = POWER_IDS[0] as number;

  constructor(parent: Node, host: PopupHost) {
    super('Powers', parent, t('tab.powers'), 1320, 700, host);
    // Equipped slots (tap to choose which one to fill).
    for (let i = 0; i < 2; i++) {
      const n = makeNode('Slot' + i, this.body, 170, 170);
      n.setPosition(-470 + i * 200, 190);
      const frame = makeGraphics('Frame', n);
      block(makeGraphics('Bg', n), 150, 150, Tones.slate, 75, 5);
      const art = makeNode('Art', n);
      const name = caption(this.body, '', 24, 190);
      name.node.setPosition(-470 + i * 200, 90);
      // Copies left of the equipped power (a badge on the slot).
      const stock = caption(n, '', 30, 90, Kit.amber);
      stock.node.setPosition(52, -58);
      const b = textButton(this.group, n, '', 150, 150, Tones.slate, () => this.pickSlot(i as 0 | 1));
      b.node.setSiblingIndex(1);
      b.label.string = '';
      art.setSiblingIndex(n.children.length - 1);
      art.setSiblingIndex(n.children.length - 1);
      stock.node.setSiblingIndex(n.children.length - 1);
      this.slots.push({ art, name, stock, frame });
    }
    this.desc = caption(this.body, '', 30, 700, hex('#2E3A52'));
    this.desc.enableShadow = false;
    this.desc.outlineWidth = 0;
    this.desc.node.setPosition(220, 250);
    // "In stock: x5 - one is used up each match you fire it."
    this.stock = caption(this.body, '', 24, 760, hex('#2E3A52'));
    this.stock.enableShadow = false;
    this.stock.outlineWidth = 0;
    this.stock.node.setPosition(220, 205);
    // Bundles: 1 / 5 / 15 copies, bigger is cheaper per copy.
    POWER_BUNDLES.forEach((bd, i) => {
      const b = textButton(this.group, this.body, '', 236, 92, i === 1 ? Tones.lime : Tones.amber, () => this.buy(i));
      b.node.setPosition(220 + (i - 1) * 250, 132);
      b.label.string = t('powers.buyN', { n: bd.n });
      b.label.fontSize = 28;
      b.label.node.setPosition(0, 16);
      const cost = makeNode('Cost', b.face);
      cost.setPosition(0, -20);
      icon('coin', cost, 34).setPosition(-40, 0);
      caption(cost, bd.price.toLocaleString(), 28, 110).node.setPosition(16, 0);
      this.buyBtns.push(b);
    });

    POWER_IDS.forEach((id, i) => {
      const b = textButton(this.group, this.body, '', CW - 30, CH - 40, Tones.slate, () => this.pick(id));
      b.node.setPosition((i - (POWER_IDS.length - 1) / 2) * (CW - 16), -130);
      const sel = makeGraphics('Sel', b.node);
      sel.lineWidth = 8;
      sel.strokeColor = Kit.lime;
      sel.roundRect(-(CW - 30) / 2 - 10, -(CH - 40) / 2 - 10, CW - 10, CH - 20, 22);
      sel.stroke();
      icon(('pw' + id) as IconName, b.face, 150).setPosition(0, 30);
      caption(b.face, t(`power.${id}`), 24, CW - 50).node.setPosition(0, -64);
      const count = caption(b.face, '', 30, 100, Kit.amber);
      count.node.setPosition(0, -100);
      const dim = makeGraphics('Dim', b.face);
      dim.fillColor = hex('#0B0D12', 140);
      dim.roundRect(-(CW - 30) / 2, -(CH - 40) / 2, CW - 30, CH - 40, 16);
      dim.fill();
      this.cards.push({ id, count, sel, dim });
    });
  }

  private pickSlot(i: 0 | 1): void {
    this.slot = i;
    const id = this.host.profile().loadout?.[i] ?? 0;
    if (id) this.picked = id;
    this.refresh();
  }

  private pick(id: number): void {
    this.picked = id;
    const p = this.host.profile();
    if (powerCount(p, id) > 0) {
      equipPower(p, this.slot, id);
      this.slot = this.slot === 0 ? 1 : 0;
    }
    this.refresh();
  }

  private buy(b: number): void {
    if (!buyPower(this.host.profile(), this.picked, b)) return this.say(t('shop.notEnough'));
    this.say(`+${POWER_BUNDLES[b].n} ${t(`power.${this.picked}`)}`);
    this.host.granted({ coins: 0, gems: 0, pack: null, packId: -1, fresh: [] });
    this.refresh();
  }

  refresh(): void {
    const p = this.host.profile();
    powers(p);
    const load = p.loadout ?? [0, 0];
    this.slots.forEach((s, i) => {
      s.art.removeAllChildren();
      if (load[i]) icon(('pw' + load[i]) as IconName, s.art, 130);
      s.name.string = load[i] ? t(`power.${load[i]}`) : t('powers.empty');
      s.stock.string = load[i] ? `x${powerCount(p, load[i])}` : '';
      s.frame.clear();
      if (i === this.slot) {
        s.frame.fillColor = Kit.lime;
        s.frame.circle(0, 0, 92);
        s.frame.fill();
      }
    });
    this.cards.forEach((c) => {
      const n = powerCount(p, c.id);
      c.count.string = `x${n}`;
      setShown(c.dim.node, n === 0);
      setShown(c.sel.node, c.id === this.picked);
    });
    this.desc.string = t(`power.${this.picked}.desc`);
    this.stock.string = t('powers.stock', { n: powerCount(p, this.picked) });
  }
}
