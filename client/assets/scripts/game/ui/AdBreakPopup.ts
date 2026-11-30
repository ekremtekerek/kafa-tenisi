import { Label, Node } from 'cc';
import { t } from '../../i18n/i18n';
import { icon, makeNode } from '../draw';
import { Popup, type PopupHost } from './DailyPopups';
import { Kit, Tones, caption, paragraph, textButton } from './kit';

/** Seconds the intro waits before the ad starts (AdMob: the player must be able to opt out). */
export const AD_BREAK_SECONDS = 5;

/**
 * Intro of a rewarded interstitial (AdMob policy): names the reward, counts
 * down, and lets the player say no before the ad starts. `decide` is called
 * once: true when the countdown ran out (play the ad), false on "No thanks"
 * or closing the window.
 */
export class AdBreakPopup extends Popup {
  private readonly line: Label;
  private readonly count: Label;
  private timer: ReturnType<typeof setInterval> | null = null;
  private left = 0;
  private decide: ((play: boolean) => void) | null = null;

  constructor(parent: Node, host: PopupHost) {
    super('AdBreak', parent, t('adbreak.title'), 900, 560, {
      ...host,
      closed: () => {
        this.finish(false);
        host.closed();
      },
    });
    const art = makeNode('Art', this.body);
    art.setPosition(-250, 40);
    icon('coins', art, 170);
    this.line = paragraph(this.body, '', 34, 440, 3);
    this.line.node.setPosition(110, 70);
    this.count = caption(this.body, '', 72, 300, Kit.amber);
    this.count.node.setPosition(110, -40);
    textButton(this.group, this.body, t('adbreak.no').toLocaleUpperCase(), 380, 76, Tones.slate, () => this.dismiss()).node.setPosition(0, -170);
  }

  /** Shows the intro for `coins`; resolves true when the ad should play. */
  ask(coins: number): Promise<boolean> {
    this.line.string = t('adbreak.line', { n: coins });
    this.left = AD_BREAK_SECONDS;
    this.paint();
    this.open();
    return new Promise((resolve) => {
      this.decide = resolve;
      this.timer = setInterval(() => {
        this.left--;
        this.paint();
        if (this.left <= 0) {
          this.hide();
          this.finish(true);
        }
      }, 1000);
    });
  }

  private paint(): void {
    this.count.string = t('adbreak.count', { n: Math.max(0, this.left) });
  }

  private finish(play: boolean): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    const d = this.decide;
    this.decide = null;
    d?.(play);
  }

  refresh(): void {}
}
