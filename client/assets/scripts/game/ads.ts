import { Graphics, Label, Node, UITransform } from 'cc';
import { t } from '../i18n/i18n';
import { hex, makeGraphics, makeNode, setShown } from './draw';
import { Kit, caption } from './ui/kit';

/**
 * Rewarded ads behind one interface. Every "watch an ad for X" button calls
 * `showRewarded()` and grants X only when it resolves true.
 *
 * Until AdMob is wired in (roadmap step 11) this is a TEST placeholder: it
 * shows a full-screen "test ad" with a short countdown, clearly labelled, so
 * the whole flow (button -> ad -> reward) can be played end to end.
 */
export interface RewardedAds {
  available(): boolean;
  showRewarded(placement: string): Promise<boolean>;
}

const TEST_AD_SECONDS = 3;

export class TestAds implements RewardedAds {
  private readonly root: Node;
  private readonly bg: Graphics;
  private readonly title: Label;
  private readonly count: Label;
  private left = 0;
  private done: ((ok: boolean) => void) | null = null;

  constructor(parent: Node) {
    this.root = makeNode('TestAd', parent);
    this.bg = makeGraphics('Bg', this.root);
    this.title = caption(this.root, '', 56, 1200, Kit.amber);
    this.title.node.setPosition(0, 60);
    this.count = caption(this.root, '', 120, 300);
    this.count.node.setPosition(0, -60);
    setShown(this.root, false);
  }

  available(): boolean {
    return true;
  }

  showRewarded(placement: string): Promise<boolean> {
    if (this.done) return Promise.resolve(false);
    const size = this.root.parent?.getComponent(UITransform)?.contentSize;
    const w = Math.max(2400, size?.width ?? 0);
    const h = Math.max(1400, size?.height ?? 0);
    this.bg.clear();
    this.bg.fillColor = hex('#05070B', 245);
    this.bg.rect(-w / 2, -h / 2, w, h);
    this.bg.fill();
    this.title.string = `${t('ad.test')} · ${placement}`;
    this.left = TEST_AD_SECONDS;
    this.count.string = String(TEST_AD_SECONDS);
    this.root.setSiblingIndex(this.root.parent!.children.length - 1);
    setShown(this.root, true);
    return new Promise((resolve) => (this.done = resolve));
  }

  /** Drive from the game loop. */
  update(dt: number): void {
    if (!this.done) return;
    this.left -= dt;
    this.count.string = String(Math.max(1, Math.ceil(this.left)));
    if (this.left <= 0) {
      setShown(this.root, false);
      const d = this.done;
      this.done = null;
      d(true);
    }
  }

  get active(): boolean {
    return this.done !== null;
  }
}
