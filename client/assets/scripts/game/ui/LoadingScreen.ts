import { Label, Node, Sprite, SpriteFrame, UIOpacity, UITransform, Vec3, resources, tween, view } from 'cc';
import { t } from '../../i18n/i18n';
import { hex, makeGraphics, makeNode } from '../draw';
import { Kit, block, caption } from './kit';

/** Loads the key art first (it is the only thing the loading screen needs). */
export function loadKeyArt(): Promise<SpriteFrame | null> {
  return new Promise((resolve) => resources.load('bg/loading/spriteFrame', SpriteFrame, (err, sf) => resolve(err ? null : sf)));
}

const BAR_W = 900;
const BAR_H = 54;

/**
 * Start-up screen (genre style): full-screen key art, the game's name in the
 * player's language, a glossy progress bar with "Loading %NN" and the version.
 * The bar eases toward the real progress so coarse steps still look smooth.
 */
export class LoadingScreen {
  readonly root: Node;
  private readonly fill: Node;
  private readonly percent: Label;
  private target = 0;
  private shown = 0;
  /** Set while an over-the-air update downloads: the bar shows that instead. */
  private updating = false;

  constructor(parent: Node, art: SpriteFrame | null, version: string) {
    this.root = makeNode('Loading', parent);
    const vs = view.getVisibleSize();
    const bg = makeGraphics('Bg', this.root);
    bg.fillColor = hex('#0B1030');
    bg.rect(-vs.width / 2, -vs.height / 2, vs.width, vs.height);
    bg.fill();
    if (art) {
      const n = makeNode('Art', this.root);
      const sp = n.addComponent(Sprite);
      sp.sizeMode = Sprite.SizeMode.CUSTOM;
      sp.trim = false;
      sp.spriteFrame = art;
      // Cover the screen, keep the aspect.
      const k = Math.max(vs.width / art.originalSize.width, vs.height / art.originalSize.height);
      n.getComponent(UITransform)!.setContentSize(art.originalSize.width * k, art.originalSize.height * k);
    }
    // Title in the top centre (kept free in the key art).
    const title = caption(this.root, t('app.title').toLocaleUpperCase(), 104, Math.min(1100, vs.width * 0.6), Kit.amber);
    title.outlineWidth = 14;
    title.node.setPosition(0, vs.height / 2 - 100);
    title.node.angle = -3;
    const pop = title.node;
    pop.setScale(0.6, 0.6, 1);
    tween(pop).to(0.45, { scale: new Vec3(1, 1, 1) }, { easing: 'backOut' }).start();

    // Progress bar.
    const bar = makeNode('Bar', this.root);
    bar.setPosition(0, -vs.height / 2 + 90);
    block(makeGraphics('Frame', bar), BAR_W + 16, BAR_H + 16, { top: hex('#3A3E49'), mid: hex('#2A2D35'), low: hex('#1E2026') }, (BAR_H + 16) / 2, 5);
    this.fill = makeNode('Fill', bar);
    this.fill.setPosition(-BAR_W / 2, 0);
    const f = makeGraphics('Shape', this.fill);
    f.fillColor = Kit.limeLow;
    f.roundRect(0, -BAR_H / 2, BAR_W, BAR_H, BAR_H / 2);
    f.fill();
    f.fillColor = Kit.lime;
    f.roundRect(0, -BAR_H / 2 + 6, BAR_W, BAR_H - 6, (BAR_H - 6) / 2);
    f.fill();
    f.fillColor = hex('#FFFFFF', 90);
    f.roundRect(12, BAR_H / 2 - 16, BAR_W - 24, 8, 4);
    f.fill();
    this.fill.setScale(0.001, 1);
    this.percent = caption(bar, '', 34, BAR_W - 40);
    const tip = caption(bar, t('loading.tip'), 28, BAR_W, hex('#FFFFFF'));
    tip.node.setPosition(0, 58);
    const ver = caption(this.root, `v${version}`, 24, 300, hex('#D8E2FF'));
    ver.horizontalAlign = Label.HorizontalAlign.RIGHT;
    ver.node.getComponent(UITransform)!.setAnchorPoint(1, 0.5);
    ver.node.setPosition(vs.width / 2 - 24, -vs.height / 2 + 30);
    this.root.addComponent(UIOpacity);
    this.render();
  }

  /** 0..1 real progress. */
  setProgress(p: number): void {
    this.target = Math.max(this.target, Math.min(1, p));
  }

  /** OTA download progress (0..1): the bar restarts and says "Updating". */
  showUpdate(p: number): void {
    if (!this.updating) {
      this.updating = true;
      this.target = this.shown = 0;
    }
    this.target = Math.max(this.target, Math.min(1, p));
  }

  update(dt: number): void {
    this.shown += (this.target - this.shown) * Math.min(1, dt * 6);
    if (this.target - this.shown < 0.002) this.shown = this.target;
    this.render();
  }

  private render(): void {
    this.fill.setScale(Math.max(0.001, this.shown), 1);
    const n = Math.round(this.shown * 100);
    this.percent.string = this.updating ? t('ota.updating', { n }) : t('loading.percent', { n });
  }

  /** Fills the bar, fades out, then removes itself. */
  finish(done: () => void): void {
    this.target = 1;
    const op = this.root.getComponent(UIOpacity)!;
    tween(op)
      .delay(0.35)
      .to(0.35, { opacity: 0 })
      .call(() => {
        this.root.destroy();
        done();
      })
      .start();
  }

  get finished(): boolean {
    return this.shown >= 0.999;
  }
}
