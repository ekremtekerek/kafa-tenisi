import { Label, Node } from 'cc';
import { t } from '../../i18n/i18n';
import { block as blockPlayer, isBlocked, unblock } from '../blocklist';
import { Popup, type PopupHost } from './DailyPopups';
import { Kit, Tones, caption, textButton } from './kit';
import type { UiButton } from './widgets';

/**
 * Report or block another player (App Store rule 1.2 for user-generated
 * content: nicknames). Opened from the leaderboard rows and the result screen.
 * Reports go to the server's moderation list (admin page); blocking hides the
 * player's name and quick chat on this phone.
 */
export class ModerationPopup extends Popup {
  private target = '';
  private readonly who: Label;
  private readonly info: Label;
  private readonly blockBtn: UiButton;

  constructor(parent: Node, host: PopupHost, private readonly report: (name: string) => void) {
    super('Moderation', parent, t('mod.title'), 860, 520, host);
    this.who = caption(this.body, '', 44, 760, Kit.amber);
    this.who.node.setPosition(0, 120);
    this.info = caption(this.body, '', 26, 760, Kit.slate);
    this.info.enableShadow = false;
    this.info.outlineWidth = 0;
    this.info.node.setPosition(0, 50);
    textButton(this.group, this.body, t('mod.report'), 340, 84, Tones.amber, () => this.sendReport()).node.setPosition(-185, -60);
    this.blockBtn = textButton(this.group, this.body, '', 340, 84, Tones.slate, () => this.toggleBlock());
    this.blockBtn.node.setPosition(185, -60);
  }

  /** The player this window is about (set before open()). */
  setTarget(name: string): void {
    this.target = name;
  }

  refresh(): void {
    this.who.string = this.target;
    this.info.string = t('mod.info');
    this.blockBtn.label.string = isBlocked(this.target) ? t('mod.unblock') : t('mod.block');
  }

  private sendReport(): void {
    if (!this.target) return;
    this.report(this.target);
    this.info.string = t('mod.reported');
  }

  private toggleBlock(): void {
    if (!this.target) return;
    if (isBlocked(this.target)) unblock(this.target);
    else blockPlayer(this.target);
    this.blockBtn.label.string = isBlocked(this.target) ? t('mod.unblock') : t('mod.block');
    this.info.string = isBlocked(this.target) ? t('mod.blocked') : t('mod.unblocked');
  }
}
