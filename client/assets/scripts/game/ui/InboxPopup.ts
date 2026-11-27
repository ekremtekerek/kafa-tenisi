import { Label, Node } from 'cc';
import { t } from '../../i18n/i18n';
import type { Prize } from '../../meta/daily';
import { hex, icon, makeGraphics, makeNode, setShown } from '../draw';
import { type IconName } from '../draw';
import { takeInbox } from '../profile';
import { sound } from '../audio';
import { Popup, type PopupHost } from './DailyPopups';
import { Kit, Tones, block, caption, textButton } from './kit';
import type { UiButton } from './widgets';

const ROWS = 4;

interface Row {
  node: Node;
  title: Label;
  coins: Label;
  gems: Label;
  coinIcon: Node;
  gemIcon: Node;
  btn: UiButton;
  id: number;
}

/** Gift box: prizes waiting to be collected (welcome gift, level-up gifts). */
export class InboxPopup extends Popup {
  private readonly rows: Row[] = [];
  private readonly empty: Label;
  private readonly all: UiButton;

  constructor(parent: Node, host: PopupHost) {
    super('Inbox', parent, t('inbox.title'), 1000, 660, host);
    for (let i = 0; i < ROWS; i++) {
      const node = makeNode('Gift' + i, this.body, 900, 100);
      node.setPosition(0, 190 - i * 112);
      block(makeGraphics('Bg', node), 900, 96, { top: hex('#5B6B8C'), mid: hex('#46546F'), low: hex('#2C3548') }, 14, 5);
      icon('gift', node, 84).setPosition(-400, 2);
      const title = caption(node, '', 30, 360);
      title.horizontalAlign = Label.HorizontalAlign.LEFT;
      title.node.setPosition(-150, 0);
      const coinIcon = icon('coin' as IconName, node, 54);
      coinIcon.setPosition(80, 0);
      const coins = caption(node, '', 28, 110, Kit.coin);
      coins.node.setPosition(150, 0);
      const gemIcon = icon('gem' as IconName, node, 50);
      gemIcon.setPosition(215, 0);
      const gems = caption(node, '', 28, 80, Kit.gem);
      gems.node.setPosition(270, 0);
      const row: Row = { node, title, coins, gems, coinIcon, gemIcon, btn: null as unknown as UiButton, id: 0 };
      row.btn = textButton(this.group, node, t('btn.collect'), 140, 64, Tones.lime, () => this.take(row.id));
      row.btn.node.setPosition(370, 0);
      this.rows.push(row);
    }
    this.empty = caption(this.body, t('inbox.empty'), 32, 800, hex('#2E3A52'));
    this.empty.enableShadow = false;
    this.empty.outlineWidth = 0;
    this.all = textButton(this.group, this.body, t('inbox.all'), 320, 80, Tones.lime, () => this.takeAll());
    this.all.node.setPosition(0, -250);
  }

  private take(id: number): void {
    const prize = takeInbox(this.host.profile(), id);
    this.give(prize);
  }

  private takeAll(): void {
    const p = this.host.profile();
    const sum: Prize = { coins: 0, gems: 0 };
    for (const item of (p.inbox ?? []).slice()) {
      const pr = takeInbox(p, item.id);
      sum.coins = (sum.coins ?? 0) + (pr?.coins ?? 0);
      sum.gems = (sum.gems ?? 0) + (pr?.gems ?? 0);
    }
    if (!sum.coins && !sum.gems) return;
    sound?.play('reward');
    this.give(sum);
  }

  refresh(): void {
    const items = this.host.profile().inbox ?? [];
    this.rows.forEach((r, i) => {
      const it = items[i];
      setShown(r.node, !!it);
      if (!it) return;
      r.id = it.id;
      r.title.string = t(it.key, { n: it.n ?? 0 });
      const c = it.prize.coins ?? 0;
      const g = it.prize.gems ?? 0;
      setShown(r.coinIcon, c > 0);
      setShown(r.coins.node, c > 0);
      setShown(r.gemIcon, g > 0);
      setShown(r.gems.node, g > 0);
      r.coins.string = `+${c.toLocaleString()}`;
      r.gems.string = `+${g}`;
    });
    setShown(this.empty.node, items.length === 0);
    setShown(this.all.node, items.length > 1);
  }
}
