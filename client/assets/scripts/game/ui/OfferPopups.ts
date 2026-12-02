import { Label, Node } from 'cc';
import { t } from '../../i18n/i18n';
import type { ProductId } from '../../platform/store';
import { PRODUCTS } from '../../platform/store';
import { isIOS } from '../../platform/native';
import { type IconName, hex, icon, makeNode, setShown } from '../draw';
import { clubActive } from '../profile';
import { Popup, type PopupHost } from './DailyPopups';
import { daysLeft } from './ProgressPopups';
import { Kit, Tones, caption, textButton } from './kit';
import type { UiButton } from './widgets';

/** The store as the popups see it (every PopupHost has it). */
export type StoreHost = PopupHost;

/** Big offer window: art, benefit lines with ticks, price button. */
abstract class OfferPopup extends Popup {
  protected readonly buyBtn: UiButton;
  protected readonly status: Label;

  constructor(name: string, parent: Node, title: string, protected readonly store: StoreHost, private readonly product: ProductId, art: IconName, lines: string[]) {
    super(name, parent, title, 1000, 640, store);
    icon(art, this.body, 260).setPosition(-300, 40);
    lines.forEach((l, i) => {
      const row = makeNode('Line' + i, this.body);
      row.setPosition(170, 170 - i * 62);
      const tick = caption(row, '✓', 34, 40, hex('#3CB01A'));
      tick.enableShadow = false;
      tick.outlineWidth = 0;
      tick.node.setPosition(-250, 0);
      const txt = caption(row, l, 28, 480, hex('#2E3A52'));
      txt.enableShadow = false;
      txt.outlineWidth = 0;
      txt.horizontalAlign = Label.HorizontalAlign.LEFT;
      txt.node.setPosition(20, 0);
    });
    this.buyBtn = textButton(this.group, this.body, '', 380, 90, Tones.lime, () => void this.purchase());
    this.buyBtn.node.setPosition(170, -168);
    this.status = caption(this.body, '', 30, 600, Kit.lime);
    this.status.node.setPosition(170, -168);
  }

  private async purchase(): Promise<void> {
    this.buyBtn.enabled = false;
    const r = await this.store.buy(this.product);
    this.buyBtn.enabled = true;
    if (r === 'ok') this.say(t('offer.thanks'));
    else if (r === 'pending') this.say(t('offer.pending'));
    else if (r === 'error') this.say(t('offer.error'));
    this.refresh();
  }

  protected abstract owned(): boolean;
  protected ownedText(): string {
    return t('offer.owned');
  }

  refresh(): void {
    const owned = this.owned();
    const price = this.store.price(this.product);
    setShown(this.buyBtn.node, !owned);
    setShown(this.status.node, owned);
    this.status.string = owned ? this.ownedText() : '';
    this.buyBtn.label.string = price || t('offer.loading');
    this.buyBtn.enabled = !!price;
  }
}

export class NoAdsPopup extends OfferPopup {
  private readonly restoreBtn: UiButton;

  constructor(parent: Node, store: StoreHost) {
    super('NoAds', parent, t('lobby.noAds'), store, PRODUCTS.noads, 'noads', [t('noads.1'), t('noads.2'), t('noads.3')]);
    // Bought it on another device or reinstalled: the store gives it back (no charge).
    this.restoreBtn = textButton(this.group, this.body, t('offer.restore'), 300, 64, Tones.slate, () => void this.restorePurchases());
    this.restoreBtn.node.setPosition(-300, -200);
    // Play restores by itself at every start; the App Store wants a button (rule 3.1.1).
    setShown(this.restoreBtn.node, isIOS());
  }

  private async restorePurchases(): Promise<void> {
    this.restoreBtn.enabled = false;
    await this.host.restore();
    this.restoreBtn.enabled = true;
    this.say(this.owned() ? t('offer.restored') : t('offer.nothingToRestore'));
    this.refresh();
  }
  protected owned(): boolean {
    return !!this.host.profile().noAds;
  }
}

export class ClubPopup extends OfferPopup {
  constructor(parent: Node, store: StoreHost) {
    super('Club', parent, t('lobby.clubCard'), store, PRODUCTS.club, 'crown', [t('club.1'), t('club.2'), t('club.3'), t('club.4'), t('club.5')]);
  }
  protected owned(): boolean {
    return clubActive(this.host.profile());
  }
  protected ownedText(): string {
    return t('club.active', { t: daysLeft((this.host.profile().clubUntil ?? 0) - Date.now()) });
  }
}
