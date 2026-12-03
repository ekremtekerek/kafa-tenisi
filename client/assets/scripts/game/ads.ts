import { Graphics, Label, Node, UITransform } from 'cc';
import { t } from '../i18n/i18n';
import { hex, makeGraphics, makeNode, setShown } from './draw';
import { Kit, caption } from './ui/kit';
import { ADMOB } from '../platform/adsConfig';
import { call, callBool, isMobileNative, on, once } from '../platform/native';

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

/** AdMob through the Android bridge (platform/native.ts). Keeps one rewarded and one interstitial loaded. */
const REWARDED_RETRY_MS = 30_000;
const REWARDED_RETRY_MAX_MS = 600_000;

export class AdMobAds implements RewardedAds {
  private ready = false;
  private rewardedFails = 0;
  private interstitialLoaded = false;

  constructor() {
    on('ads.ready', (ok) => {
      this.ready = ok === '1';
      if (this.ready) {
        call('loadRewarded', ADMOB.rewarded);
        call('loadInterstitial', ADMOB.interstitial);
        call('loadRewardedInterstitial', ADMOB.rewardedInterstitial);
      }
    });
    on('ads.rewardedLoaded', () => (this.rewardedFails = 0));
    // Sent by native builds from 1.2 on; older builds never say, so prepareBreak() reloads to be safe.
    on('ads.interstitialLoaded', () => (this.interstitialLoaded = true));
    on('ads.interstitialFailed', () => (this.interstitialLoaded = false));
    on('ads.rewardedFailed', () => {
      // No fill is the normal case for a new app: back off (30 s, 1, 2, 4 ... 10 min)
      // so a long session does not flood AdMob with requests and sink the match rate.
      // A tap on a rewarded button still asks for one right away (showRewarded).
      const delay = Math.min(REWARDED_RETRY_MS * 2 ** this.rewardedFails, REWARDED_RETRY_MAX_MS);
      this.rewardedFails++;
      setTimeout(() => this.ready && !callBool('rewardedReady') && call('loadRewarded', ADMOB.rewarded), delay);
    });
    call('initAds');
  }

  available(): boolean {
    return this.ready;
  }

  async showRewarded(_placement: string): Promise<boolean> {
    if (!this.ready) return false;
    if (!callBool('rewardedReady')) {
      call('loadRewarded', ADMOB.rewarded);
      const loaded = await Promise.race([once('ads.rewardedLoaded').then(() => true), wait(6000).then(() => false)]);
      if (!loaded) return false;
    }
    const done = once('ads.rewardedDone');
    call('showRewarded');
    const earned = (await done) === '1';
    call('loadRewarded', ADMOB.rewarded);
    return earned;
  }

  /** Shows the loaded interstitial; true when one was on screen (native says "1" on dismiss). */
  async showInterstitial(): Promise<boolean> {
    if (!this.ready) return false;
    const done = once('ads.interstitialDone');
    call('showInterstitial');
    const shown = (await Promise.race([done, wait(60_000).then(() => '1')])) === '1';
    this.interstitialLoaded = false;
    call('loadInterstitial', ADMOB.interstitial);
    return shown;
  }

  /**
   * Called at kick-off of a match that ends with an ad break: a failed load is
   * otherwise only retried after the next break, so that break would show nothing.
   * One request per break at most; skipped when an ad is already waiting.
   */
  prepareBreak(): void {
    if (!this.ready) return;
    if (!callBool('rewardedInterstitialReady')) call('loadRewardedInterstitial', ADMOB.rewardedInterstitial);
    if (!this.interstitialLoaded) call('loadInterstitial', ADMOB.interstitial);
  }

  /** A rewarded interstitial is loaded (show the game's intro screen first). */
  rewardedInterstitialReady(): boolean {
    return this.ready && callBool('rewardedInterstitialReady');
  }

  /** Shows the loaded rewarded interstitial; true when the reward was earned. */
  async showRewardedInterstitial(): Promise<boolean> {
    if (!this.ready) return false;
    const done = once('ads.riDone');
    call('showRewardedInterstitial');
    const earned = (await Promise.race([done, wait(90_000).then(() => '0')])) === '1';
    call('loadRewardedInterstitial', ADMOB.rewardedInterstitial);
    return earned;
  }
}

function wait(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

/**
 * What the game uses: AdMob on Android, the labelled test placeholder
 * elsewhere (web / editor). Interstitials only happen on Android.
 */
export class Ads implements RewardedAds {
  private readonly admob: AdMobAds | null;
  readonly test: TestAds;

  constructor(parent: Node) {
    this.test = new TestAds(parent);
    this.admob = isMobileNative() ? new AdMobAds() : null;
  }

  available(): boolean {
    return this.admob ? this.admob.available() : true;
  }

  showRewarded(placement: string): Promise<boolean> {
    return this.admob ? this.admob.showRewarded(placement) : this.test.showRewarded(placement);
  }

  showInterstitial(): Promise<boolean> {
    return this.admob ? this.admob.showInterstitial() : Promise.resolve(false);
  }

  rewardedInterstitialReady(): boolean {
    return this.admob ? this.admob.rewardedInterstitialReady() : false;
  }

  prepareBreak(): void {
    this.admob?.prepareBreak();
  }

  showRewardedInterstitial(): Promise<boolean> {
    return this.admob ? this.admob.showRewardedInterstitial() : Promise.resolve(false);
  }

  update(dt: number): void {
    this.test.update(dt);
  }

  get active(): boolean {
    return this.test.active;
  }
}
