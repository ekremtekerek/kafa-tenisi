import { Graphics, Label, Node } from 'cc';
import { t } from '../../i18n/i18n';
import {
  CALENDAR,
  COACH_CAP_HOURS,
  COACH_PER_HOUR,
  FREE_PACKS_PER_DAY,
  QUEST_BONUS,
  type Prize,
  VIDEO_CHEST_GOAL,
  VIDEO_CHEST_PRIZE,
  VIDEO_PRIZE,
  canClaimBonus,
  canClaimCalendar,
  claimCalendar,
  claimQuest,
  coachCoins,
  dayKey,
  msToMidnight,
  questPrize,
} from '../../meta/daily';
import { type IconName, hex, icon, makeGraphics, makeNode, setShown } from '../draw';
import { type Granted, type Profile, daily, grantPrize, login, questEvent, saveProfile } from '../profile';
import { closeButton } from './CharactersScreen';
import type { BuyResult, ProductId } from '../../platform/store';
import { sound } from '../audio';
import { type Frame, Screen, popIn } from './screen';
import { Kit, Tones, block, caption, textButton } from './kit';
import { type UiButton, progressBar } from './widgets';

/** Icon + short text for a prize. */
export function prizeLook(p: Prize): { icon: IconName; text: string } {
  if (p.pack !== undefined) return { icon: `pack${p.pack}` as IconName, text: t(`pack.${p.pack}`) };
  if (p.gems) return { icon: 'gem', text: `+${p.gems}` };
  return { icon: 'coin', text: `+${(p.coins ?? 0).toLocaleString()}` };
}

export function clock(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = s % 60;
  const p = (n: number) => (n < 10 ? '0' : '') + n;
  return `${p(h)}:${p(m)}:${p(ss)}`;
}

/** What the popups need from the game: profile, ads, and showing what was won. */
export interface PopupHost {
  profile(): Profile;
  watchAd(placement: string): Promise<boolean>;
  granted(g: Granted): void;
  /** A popup was closed (refresh the lobby). */
  closed(): void;
  /** Store: localised price ('' while unknown) and purchase. */
  price(id: ProductId): string;
  buy(id: ProductId): Promise<BuyResult>;
  /** Restore purchases (the kept product); resolves when the store is done. */
  restore(): Promise<void>;
}

/**
 * Centered window (genre style): dimmed backdrop, panel with a blue-purple
 * title band and a red close button. Subclasses fill `body`.
 */
export abstract class Popup extends Screen {
  private readonly dim: Graphics;
  protected readonly panel: Node;
  protected readonly body: Node;
  protected readonly title: Label;
  protected readonly toast: Label;
  private toastT = 0;

  constructor(name: string, parent: Node, titleText: string, protected readonly pw: number, protected readonly ph: number, protected readonly host: PopupHost) {
    super(name, parent);
    this.dim = makeGraphics('Dim', this.root);
    this.panel = makeNode('Panel', this.root, pw, ph);
    const g = makeGraphics('Bg', this.panel);
    block(g, pw, ph, { top: hex('#4C5A78'), mid: hex('#3A4660'), low: hex('#232B3D') }, 24, 8);
    g.fillColor = hex('#DDE3EE');
    g.roundRect(-pw / 2 + 16, -ph / 2 + 16, pw - 32, ph - 120, 16);
    g.fill();
    const band = makeGraphics('Band', this.panel);
    block(band, pw - 20, 84, { top: hex('#5A7BFF'), mid: hex('#4A55D8'), low: hex('#2E2F8F') }, 18, 4);
    band.node.setPosition(0, ph / 2 - 52);
    this.title = caption(this.panel, titleText.toLocaleUpperCase(), 50, pw - 200, Kit.amber);
    this.title.node.setPosition(0, ph / 2 - 50);
    const close = closeButton(
      this.group,
      this.panel,
      () => {
        this.hide();
        this.host.closed();
      },
      80,
    );
    close.node.setPosition(pw / 2 - 30, ph / 2 - 30);
    this.body = makeNode('Body', this.panel);
    this.body.setPosition(0, -50);
    this.toast = caption(this.root, '', 44, 900, Kit.amber);
    setShown(this.toast.node, false);
  }

  /** Closes like the X button (Android back). */
  dismiss(): void {
    this.hide();
    this.host.closed();
  }

  open(): void {
    this.refresh();
    this.show();
    popIn(this.panel, 0, 0.7);
  }

  abstract refresh(): void;

  protected say(msg: string): void {
    this.toast.string = msg;
    setShown(this.toast.node, true);
    popIn(this.toast.node, 0, 0.6);
    this.toastT = 1.3;
  }

  protected give(prize: Prize | null): void {
    if (!prize) return;
    sound?.play('reward');
    const g = grantPrize(this.host.profile(), prize);
    this.host.granted(g);
    if (!g.pack) this.say(prizeLook(prize).text);
    this.refresh();
  }

  update(dt: number): void {
    if (this.toastT > 0) {
      this.toastT -= dt;
      if (this.toastT <= 0) setShown(this.toast.node, false);
    }
    this.tick(dt);
  }

  protected tick(_dt: number): void {}

  layout(f: Frame): void {
    const { w, h } = f;
    this.dim.clear();
    this.dim.fillColor = hex('#05070B', 190);
    this.dim.rect(-w / 2, -h / 2, w, h);
    this.dim.fill();
    const k = Math.min(1, (f.top - f.bottom - 30) / this.ph, (f.right - f.left - 30) / this.pw);
    this.panel.setScale(k, k);
    this.panel.setPosition(0, (f.top + f.bottom) / 2);
    this.toast.node.setPosition(0, f.bottom + 80);
  }
}

// ------------------------------------------------------------------ calendar

const TILE = 150;

export class CalendarPopup extends Popup {
  private readonly tiles: { node: Node; check: Node; glow: Graphics }[] = [];
  private readonly claim: UiButton;
  private readonly wait: Label;
  private shownSec = -1;

  constructor(parent: Node, host: PopupHost) {
    super('Calendar', parent, t('lobby.daily'), 1240, 640, host);
    CALENDAR.forEach((prize, i) => {
      const row = Math.floor(i / 7);
      const col = i % 7;
      const big = i === 6 || i === 13;
      const n = makeNode('Day' + i, this.body, TILE, TILE + 20);
      n.setPosition((col - 3) * (TILE + 18), 150 - row * (TILE + 50));
      const glow = makeGraphics('Glow', n);
      const g = makeGraphics('Bg', n);
      block(g, TILE, TILE + 20, big ? { top: hex('#FFE07A'), mid: hex('#FFC21A'), low: hex('#C07A00') } : { top: hex('#7FA8FF'), mid: hex('#4F7DEB'), low: hex('#2E4FA8') }, 14, 5);
      const look = prizeLook(prize);
      icon(look.icon, n, big ? 120 : 96).setPosition(0, 12);
      const txt = caption(n, prize.pack !== undefined ? '' : look.text, 30, TILE - 10, prize.gems ? Kit.gem : Kit.coin);
      txt.node.setPosition(0, -50);
      const day = caption(n, t('cal.day', { n: i + 1 }), 22, TILE - 10);
      day.node.setPosition(0, 70);
      const check = makeNode('Check', n);
      const cg = makeGraphics('Tick', check);
      cg.fillColor = hex('#0B0D12', 150);
      cg.roundRect(-TILE / 2, -TILE / 2 - 10, TILE, TILE + 20, 14);
      cg.fill();
      for (const [lw, col] of [
        [22, Kit.outline],
        [12, hex('#7CF04A')],
      ] as const) {
        cg.lineWidth = lw;
        cg.strokeColor = col;
        cg.moveTo(-34, 0);
        cg.lineTo(-8, -26);
        cg.lineTo(40, 30);
        cg.stroke();
      }
      this.tiles.push({ node: n, check, glow });
    });
    this.claim = textButton(this.group, this.body, t('btn.collect'), 300, 84, Tones.lime, () => this.doClaim());
    this.claim.node.setPosition(0, -210);
    this.wait = caption(this.body, '', 30, 600, hex('#2E3A52'));
    this.wait.node.setPosition(0, -210);
    this.wait.enableShadow = false;
    this.wait.outlineWidth = 0;
  }

  private doClaim(): void {
    const p = this.host.profile();
    const prize = claimCalendar(login(p), dayKey(Date.now()));
    saveProfile(p);
    this.give(prize);
  }

  refresh(): void {
    const l = login(this.host.profile());
    const can = canClaimCalendar(l, dayKey(Date.now()));
    // Slots before `next` are taken; `next` is today's when claimable.
    this.tiles.forEach((tile, i) => {
      setShown(tile.check, i < l.next);
      tile.glow.clear();
      if (can && i === l.next) {
        tile.glow.fillColor = hex('#B4F45A', 200);
        tile.glow.roundRect(-TILE / 2 - 12, -TILE / 2 - 22, TILE + 24, TILE + 44, 20);
        tile.glow.fill();
      }
    });
    setShown(this.claim.node, can);
    setShown(this.wait.node, !can);
  }

  protected tick(): void {
    if (!this.visible) return;
    const s = Math.floor(msToMidnight(Date.now()) / 1000);
    if (s !== this.shownSec) {
      this.shownSec = s;
      this.wait.string = t('cal.tomorrow', { t: clock(s * 1000) });
    }
  }
}

// ------------------------------------------------------------------ quests

export class QuestsPopup extends Popup {
  private readonly rows: { node: Node; name: Label; bar: { set: (t: number) => void }; prog: Label; prizeIcon: Node; prizeText: Label; btn: UiButton; done: Node }[] = [];
  private readonly bonusBtn: UiButton;
  private readonly bonusProg: Label;
  private readonly renew: Label;
  private shownSec = -1;

  constructor(parent: Node, host: PopupHost) {
    super('Quests', parent, t('tab.quests'), 1240, 660, host);
    for (let i = 0; i < 4; i++) {
      const n = makeNode('Quest' + i, this.body, 800, 100);
      n.setPosition(-200, 180 - i * 106);
      const g = makeGraphics('Bg', n);
      block(g, 800, 96, { top: hex('#5B6B8C'), mid: hex('#46546F'), low: hex('#2C3548') }, 14, 5);
      const name = caption(n, '', 30, 420);
      name.node.setPosition(-160, 20);
      const bar = progressBar(n, 420, 28, Kit.lime);
      bar.node.setPosition(-160, -20);
      const prog = caption(bar.node, '', 22, 200);
      const prizeIcon = makeNode('Prize', n);
      prizeIcon.setPosition(130, 0);
      const prizeText = caption(n, '', 30, 120, Kit.coin);
      prizeText.node.setPosition(200, 0);
      const btn = textButton(this.group, n, t('btn.collect'), 140, 64, Tones.lime, () => this.claimAt(i));
      btn.node.setPosition(320, 0);
      const done = makeNode('Done', n);
      done.setPosition(320, 0);
      const dg = makeGraphics('Tick', done);
      for (const [lw, col] of [
        [20, Kit.outline],
        [11, hex('#7CF04A')],
      ] as const) {
        dg.lineWidth = lw;
        dg.strokeColor = col;
        dg.moveTo(-26, 0);
        dg.lineTo(-6, -20);
        dg.lineTo(30, 22);
        dg.stroke();
      }
      this.rows.push({ node: n, name, bar, prog, prizeIcon, prizeText, btn, done });
    }
    // Big prize on the right.
    const side = makeNode('Bonus', this.body, 340, 460);
    side.setPosition(400, 0);
    block(makeGraphics('Bg', side), 340, 460, { top: hex('#6D4CFF'), mid: hex('#5236D6'), low: hex('#2F1E8A') }, 18, 6);
    const bt = caption(side, t('quests.bonus').toLocaleUpperCase(), 32, 300, Kit.amber);
    bt.node.setPosition(0, 190);
    icon(`pack${QUEST_BONUS.pack ?? 1}` as IconName, side, 230).setPosition(0, 40);
    this.bonusProg = caption(side, '', 28, 300);
    this.bonusProg.node.setPosition(0, -110);
    this.bonusBtn = textButton(this.group, side, t('btn.collect'), 240, 72, Tones.lime, () => this.claimBonus());
    this.bonusBtn.node.setPosition(0, -180);
    this.renew = caption(this.body, '', 24, 700, hex('#2E3A52'));
    this.renew.enableShadow = false;
    this.renew.outlineWidth = 0;
    this.renew.node.setPosition(-200, -232);
  }

  private claimAt(i: number): void {
    const p = this.host.profile();
    const prize = claimQuest(daily(p), i);
    saveProfile(p);
    this.give(prize);
  }

  private claimBonus(): void {
    const p = this.host.profile();
    const d = daily(p);
    if (!canClaimBonus(d)) return;
    d.bonusClaimed = true;
    saveProfile(p);
    this.give(QUEST_BONUS);
  }

  refresh(): void {
    const d = daily(this.host.profile());
    d.quests.forEach((q, i) => {
      const r = this.rows[i];
      if (!r) return;
      r.name.string = t(`quest.${q.id}`, { n: q.goal });
      r.bar.set(q.prog / q.goal);
      r.prog.string = `${q.prog}/${q.goal}`;
      const look = prizeLook(questPrize(q.id));
      r.prizeIcon.removeAllChildren();
      icon(look.icon, r.prizeIcon, 70);
      r.prizeText.string = look.text;
      r.prizeText.color = look.icon === 'gem' ? Kit.gem : Kit.coin;
      const ready = !q.claimed && q.prog >= q.goal;
      setShown(r.btn.node, ready);
      setShown(r.done, q.claimed);
    });
    const done = d.quests.filter((q) => q.claimed).length;
    this.bonusProg.string = `${done}/${d.quests.length}`;
    setShown(this.bonusBtn.node, canClaimBonus(d));
  }

  protected tick(): void {
    if (!this.visible) return;
    const s = Math.floor(msToMidnight(Date.now()) / 1000);
    if (s !== this.shownSec) {
      this.shownSec = s;
      this.renew.string = t('quests.renew', { t: clock(s * 1000) });
    }
  }
}

// ------------------------------------------------------------------ watch & earn

export class WatchPopup extends Popup {
  private readonly chestBar: { set: (t: number) => void };
  private readonly chestText: Label;
  private readonly chestBtn: UiButton;
  private readonly packLeft: Label;
  private readonly packBtn: UiButton;

  constructor(parent: Node, host: PopupHost) {
    super('Watch', parent, t('lobby.watch'), 1000, 640, host);
    const card = (x: number, title: string, art: IconName) => {
      const n = makeNode('Card', this.body, 400, 470);
      n.setPosition(x, 0);
      block(makeGraphics('Bg', n), 400, 470, { top: hex('#3BA9FF'), mid: hex('#1F86E0'), low: hex('#0F4E94') }, 18, 6);
      caption(n, title.toLocaleUpperCase(), 34, 370, Kit.amber).node.setPosition(0, 196);
      icon(art, n, 230).setPosition(0, 50);
      return n;
    };
    const chest = card(-220, t('watch.chest'), 'chest');
    const bar = progressBar(chest, 320, 34, Kit.lime);
    bar.node.setPosition(0, -100);
    this.chestBar = bar;
    this.chestText = caption(bar.node, '', 24, 300);
    this.chestBtn = textButton(this.group, chest, '', 300, 76, Tones.ad, () => void this.watchChest());
    this.chestBtn.node.setPosition(0, -180);

    const pack = card(220, t('watch.free'), 'pack0');
    this.packLeft = caption(pack, '', 26, 320);
    this.packLeft.node.setPosition(0, -100);
    this.packBtn = textButton(this.group, pack, `▶ ${t('watch.watch')}`, 300, 76, Tones.ad, () => void this.watchPack());
    this.packBtn.node.setPosition(0, -180);
  }

  private async watchChest(): Promise<void> {
    const p = this.host.profile();
    const d = daily(p);
    if (d.videos >= VIDEO_CHEST_GOAL) {
      if (d.chestOpened) return;
      d.chestOpened = true;
      saveProfile(p);
      this.give(VIDEO_CHEST_PRIZE);
      return;
    }
    if (!(await this.host.watchAd('chest'))) return;
    d.videos++;
    questEvent(p, 'video');
    this.give(VIDEO_PRIZE);
  }

  private async watchPack(): Promise<void> {
    const p = this.host.profile();
    const d = daily(p);
    if (d.freePacks >= FREE_PACKS_PER_DAY) return;
    if (!(await this.host.watchAd('free_pack'))) return;
    d.freePacks++;
    questEvent(p, 'video');
    this.give({ pack: 0 });
  }

  refresh(): void {
    const d = daily(this.host.profile());
    this.chestBar.set(d.videos / VIDEO_CHEST_GOAL);
    this.chestText.string = `${d.videos}/${VIDEO_CHEST_GOAL}`;
    const full = d.videos >= VIDEO_CHEST_GOAL;
    this.chestBtn.label.string = full ? t('watch.open') : `▶ ${t('watch.watch')}`;
    this.chestBtn.enabled = !(full && d.chestOpened);
    setShown(this.chestBtn.node, !(full && d.chestOpened));
    const left = FREE_PACKS_PER_DAY - d.freePacks;
    this.packLeft.string = t('watch.left', { n: left });
    setShown(this.packBtn.node, left > 0);
  }
}

// ------------------------------------------------------------------ coach

export class CoachPopup extends Popup {
  private readonly bar: { node: Node; set: (t: number) => void };
  private readonly amount: Label;
  private readonly btn: UiButton;
  private acc = 0;

  constructor(parent: Node, host: PopupHost) {
    super('Coach', parent, t('tab.coach'), 900, 600, host);
    icon('coach', this.body, 260).setPosition(-230, 40);
    const rate = caption(this.body, t('coach.rate', { n: COACH_PER_HOUR }), 40, 420, Kit.coin);
    rate.node.setPosition(150, 150);
    const cap = caption(this.body, t('coach.cap', { n: COACH_CAP_HOURS }), 26, 420, hex('#2E3A52'));
    cap.enableShadow = false;
    cap.outlineWidth = 0;
    cap.node.setPosition(150, 100);
    icon('coins', this.body, 150).setPosition(150, 10);
    this.bar = progressBar(this.body, 400, 40, Kit.coin);
    this.bar.node.setPosition(150, -90);
    this.amount = caption(this.body, '', 30, 380);
    this.amount.node.setPosition(150, -90);
    this.btn = textButton(this.group, this.body, t('btn.collect'), 300, 84, Tones.lime, () => this.collect());
    this.btn.node.setPosition(150, -180);
  }

  private collect(): void {
    const p = this.host.profile();
    const now = Date.now();
    const coins = coachCoins(p.coachSince ?? now, now);
    if (coins <= 0) return;
    p.coachSince = now;
    saveProfile(p);
    this.give({ coins });
  }

  refresh(): void {
    const p = this.host.profile();
    if (p.coachSince === undefined) {
      p.coachSince = Date.now();
      saveProfile(p);
    }
    const max = COACH_PER_HOUR * COACH_CAP_HOURS;
    const c = coachCoins(p.coachSince, Date.now());
    this.bar.set(c / max);
    this.amount.string = `${c.toLocaleString()} / ${max.toLocaleString()}`;
    setShown(this.btn.node, c > 0);
  }

  protected tick(dt: number): void {
    if (!this.visible) return;
    this.acc += dt;
    if (this.acc >= 1) {
      this.acc = 0;
      this.refresh();
    }
  }
}
