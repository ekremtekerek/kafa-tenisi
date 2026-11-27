import { Label, Node, Vec3, tween } from 'cc';
import { t } from '../../i18n/i18n';
import {
  ARENA_ROAD,
  ARENA_RULES,
  ARENA_TICKETS,
  ARENA_TIERS,
  COLLECTIONS,
  EVENT_STEPS,
  SCRATCH_PER_DAY,
  WHEEL,
  WHEEL_AD_SPINS,
  claimArena,
  claimEvent,
  scratchPrize,
  spinWheel,
  weekEndsAt,
} from '../../meta/content';
import type { Prize } from '../../meta/daily';
import { rngFrom } from '../../meta/economy';
import { Looks, makeHead } from '../character';
import { type IconName, hex, icon, makeGraphics, makeNode, setShown } from '../draw';
import { arena, arenaTicketsLeft, charLevel, claimCollection, collectionDone, daily, owns, saveProfile, weeklyEvent } from '../profile';
import { sound } from '../audio';
import { Popup, type PopupHost, prizeLook } from './DailyPopups';
import { RoadPopup, type RoadItem, Tile, daysLeft } from './ProgressPopups';
import { Kit, Tones, block, caption, textButton } from './kit';
import type { UiButton } from './widgets';

const rng = () => rngFrom((Date.now() ^ (Math.random() * 0x7fffffff)) >>> 0);

// ------------------------------------------------------------------ mini games

const SEG_COLORS = ['#FF5A5F', '#3A86FF', '#FFC21A', '#8BE428', '#B04CFF', '#2EC4B6', '#FF8C1A', '#E83E8C'];

export class MiniGamesPopup extends Popup {
  open(): void {
    this.cover.setScale(1, 1, 1);
    this.scratchArt.removeAllChildren();
    super.open();
  }

  private readonly wheel: Node;
  private readonly spinBtn: UiButton;
  private readonly spinLeft: Label;
  private readonly cover: Node;
  private readonly scratchArt: Node;
  private readonly scratchBtn: UiButton;
  private readonly scratchLeft: Label;
  private busy = false;

  constructor(parent: Node, host: PopupHost) {
    super('MiniGames', parent, t('tab.minigames'), 1240, 680, host);
    // Lucky wheel (left).
    const wheelBox = makeNode('WheelBox', this.body);
    wheelBox.setPosition(-280, 40);
    this.wheel = makeNode('Wheel', wheelBox);
    const R = 200;
    const g = makeGraphics('Segments', this.wheel);
    g.fillColor = Kit.outline;
    g.circle(0, 0, R + 12);
    g.fill();
    WHEEL.forEach((seg, i) => {
      // Segment i is centred on angle 90 - i*45 (clockwise from the top).
      const mid = Math.PI / 2 - (i * Math.PI) / 4;
      g.fillColor = hex(SEG_COLORS[i]);
      g.moveTo(0, 0);
      for (let k = 0; k <= 8; k++) {
        const a = mid + Math.PI / 8 - (k / 8) * (Math.PI / 4);
        g.lineTo(Math.cos(a) * R, Math.sin(a) * R);
      }
      g.close();
      g.fill();
      const look = prizeLook(seg.prize);
      const ic = icon(look.icon, this.wheel, 70);
      ic.setPosition(Math.cos(mid) * R * 0.66, Math.sin(mid) * R * 0.66);
      ic.angle = (mid * 180) / Math.PI - 90;
    });
    g.fillColor = Kit.outline;
    g.circle(0, 0, 34);
    g.fill();
    g.fillColor = Kit.amber;
    g.circle(0, 0, 26);
    g.fill();
    // Pointer on top.
    const ptr = makeGraphics('Pointer', wheelBox);
    ptr.fillColor = Kit.outline;
    ptr.moveTo(-30, R + 40);
    ptr.lineTo(30, R + 40);
    ptr.lineTo(0, R - 12);
    ptr.close();
    ptr.fill();
    ptr.fillColor = hex('#FFFFFF');
    ptr.moveTo(-22, R + 34);
    ptr.lineTo(22, R + 34);
    ptr.lineTo(0, R - 2);
    ptr.close();
    ptr.fill();
    this.spinBtn = textButton(this.group, this.body, '', 300, 80, Tones.lime, () => void this.spin());
    this.spinBtn.node.setPosition(-280, -230);
    this.spinLeft = caption(this.body, '', 24, 400, hex('#2E3A52'));
    this.spinLeft.enableShadow = false;
    this.spinLeft.outlineWidth = 0;
    this.spinLeft.node.setPosition(-280, -285);

    // Scratch card (right).
    const card = makeNode('Scratch', this.body, 420, 420);
    card.setPosition(300, 60);
    block(makeGraphics('Bg', card), 400, 400, { top: hex('#3BA9FF'), mid: hex('#1F86E0'), low: hex('#0F4E94') }, 22, 6);
    caption(card, t('mini.scratch').toLocaleUpperCase(), 34, 360, Kit.amber).node.setPosition(0, 160);
    this.scratchArt = makeNode('Prize', card);
    this.scratchArt.setPosition(0, -10);
    this.cover = makeNode('Cover', card);
    this.cover.setPosition(0, -10);
    const cg = makeGraphics('Silver', this.cover);
    block(cg, 300, 240, { top: hex('#E4E8EE'), mid: hex('#C3C9D3'), low: hex('#8E96A3') }, 16, 4);
    icon('scratch', this.cover, 150);
    this.scratchBtn = textButton(this.group, this.body, '', 300, 80, Tones.ad, () => void this.scratch());
    this.scratchBtn.node.setPosition(300, -230);
    this.scratchLeft = caption(this.body, '', 24, 400, hex('#2E3A52'));
    this.scratchLeft.enableShadow = false;
    this.scratchLeft.outlineWidth = 0;
    this.scratchLeft.node.setPosition(300, -285);
  }

  private async spin(): Promise<void> {
    if (this.busy) return;
    const p = this.host.profile();
    const d = daily(p);
    const free = !d.wheelFree;
    if (!free) {
      if ((d.wheelAds ?? 0) >= WHEEL_AD_SPINS) return;
      if (!(await this.host.watchAd('wheel'))) return;
      d.wheelAds = (d.wheelAds ?? 0) + 1;
    } else {
      d.wheelFree = true;
    }
    saveProfile(p);
    const idx = spinWheel(rng());
    this.busy = true;
    // Land segment idx under the top pointer after several turns.
    const start = this.wheel.angle % 360;
    this.wheel.angle = start;
    const target = 360 * 6 + idx * 45;
    tween(this.wheel)
      .to(3.2, { angle: target }, { easing: 'cubicOut' })
      .call(() => {
        this.busy = false;
        this.give(WHEEL[idx].prize);
      })
      .start();
    sound?.play('power', 0.6);
    this.refresh();
  }

  private async scratch(): Promise<void> {
    if (this.busy) return;
    const p = this.host.profile();
    const d = daily(p);
    if ((d.scratches ?? 0) >= SCRATCH_PER_DAY) return;
    // Cover back on for this round (the last prize stays visible until now).
    this.cover.setScale(1, 1, 1);
    this.scratchArt.removeAllChildren();
    if (!(await this.host.watchAd('scratch'))) return;
    d.scratches = (d.scratches ?? 0) + 1;
    saveProfile(p);
    const prize: Prize = scratchPrize(rng());
    this.scratchArt.removeAllChildren();
    const look = prizeLook(prize);
    icon(look.icon, this.scratchArt, 170);
    caption(this.scratchArt, look.text, 40, 300, look.icon === 'gem' ? Kit.gem : Kit.coin).node.setPosition(0, -100);
    this.busy = true;
    this.cover.setScale(1, 1, 1);
    tween(this.cover)
      .to(0.6, { scale: new Vec3(0, 0, 1) }, { easing: 'backIn' })
      .call(() => {
        this.busy = false;
        this.give(prize);
      })
      .start();
  }

  refresh(): void {
    const d = daily(this.host.profile());
    const adsLeft = WHEEL_AD_SPINS - (d.wheelAds ?? 0);
    this.spinBtn.label.string = !d.wheelFree ? t('mini.spinFree') : `▶ ${t('mini.spin')}`;
    setShown(this.spinBtn.node, !d.wheelFree || adsLeft > 0);
    this.spinLeft.string = d.wheelFree ? t('watch.left', { n: adsLeft }) : '';
    const sLeft = SCRATCH_PER_DAY - (d.scratches ?? 0);
    this.scratchBtn.label.string = `▶ ${t('mini.scratchBtn')}`;
    setShown(this.scratchBtn.node, sLeft > 0);
    this.scratchLeft.string = t('watch.left', { n: sLeft });
  }
}

// ------------------------------------------------------------------ weekly event

export class EventPopup extends RoadPopup {
  constructor(parent: Node, host: PopupHost) {
    super('Event', parent, t('lobby.event'), host, 'event');
  }
  protected items(): RoadItem[] {
    const e = weeklyEvent(this.host.profile());
    return EVENT_STEPS.map((s, i) => ({ head: t('event.matches', { n: s.matches }), prize: s.prize, state: i < e.claimed ? 'done' : e.matches >= s.matches ? 'ready' : 'locked' }));
  }
  protected claim(): Prize | null {
    const p = this.host.profile();
    const prize = claimEvent(weeklyEvent(p));
    saveProfile(p);
    return prize;
  }
  protected header(): string {
    const e = weeklyEvent(this.host.profile());
    return `${t('event.played', { n: e.matches })} · ${t('season.ends', { t: daysLeft(weekEndsAt(Date.now()) - Date.now()) })}`;
  }
}

// ------------------------------------------------------------------ arena

export class ArenaPopup extends Popup {
  private tier = 0;
  private readonly tierBtns: UiButton[] = [];
  private readonly tickets: Label;
  private readonly tokens: Label;
  private readonly play: UiButton;
  private readonly tiles: Tile[] = [];
  private readonly claimBtn: UiButton;

  constructor(parent: Node, host: PopupHost, private readonly start: (tier: number) => void) {
    super('Arena', parent, t('arena.title'), 1300, 720, host);
    icon('arena', this.body, 150).setPosition(-540, 240);
    const rule = caption(this.body, t('arena.rule', { s: ARENA_RULES.seconds, n: ARENA_RULES.target }), 30, 700, hex('#2E3A52'));
    rule.enableShadow = false;
    rule.outlineWidth = 0;
    rule.node.setPosition(-100, 270);
    this.tickets = caption(this.body, '', 30, 300, Kit.amber);
    this.tickets.node.setPosition(-100, 222);
    this.tokens = caption(this.body, '', 34, 260, Kit.amber);
    this.tokens.node.setPosition(450, 250);
    ARENA_TIERS.forEach((tr, i) => {
      const b = textButton(this.group, this.body, `${t(`arena.tier.${i}`)}  +${tr.tokens}`, 260, 76, Tones.slate, () => this.pickTier(i));
      b.node.setPosition(-330 + i * 330, 130);
      this.tierBtns.push(b);
    });
    this.play = textButton(this.group, this.body, t('arena.play'), 340, 84, Tones.lime, () => this.go());
    this.play.node.setPosition(0, 30);
    // Token road.
    for (let i = 0; i < 6; i++) {
      const tile = new Tile(this.body, { top: hex('#FFB36B'), mid: hex('#F08A1A'), low: hex('#A85A00') });
      tile.node.setPosition((i - 2.5) * 170, -150);
      tile.node.setScale(0.92, 0.92);
      this.tiles.push(tile);
    }
    this.claimBtn = textButton(this.group, this.body, t('btn.collect'), 240, 66, Tones.lime, () => this.claim());
    this.claimBtn.node.setPosition(0, -280);
  }

  private pickTier(i: number): void {
    this.tier = i;
    this.refresh();
  }

  private go(): void {
    if (arenaTicketsLeft(this.host.profile()) <= 0) return this.say(t('arena.noTickets'));
    this.hide();
    this.start(this.tier);
  }

  private claim(): void {
    const p = this.host.profile();
    const prize = claimArena(arena(p));
    saveProfile(p);
    this.give(prize);
  }

  refresh(): void {
    const p = this.host.profile();
    const a = arena(p);
    this.tickets.string = t('arena.tickets', { n: arenaTicketsLeft(p), m: ARENA_TICKETS });
    this.tokens.string = t('arena.tokens', { n: a.tokens });
    this.tierBtns.forEach((b, i) => {
      b.node.setScale(i === this.tier ? 1.08 : 1, i === this.tier ? 1.08 : 1);
      b.label.color = i === this.tier ? Kit.amber : hex('#FFFFFF');
    });
    // Show the window of the road around the next reward.
    const first = Math.max(0, Math.min(ARENA_ROAD.length - 6, a.claimed - 1));
    this.tiles.forEach((tile, i) => {
      const k = first + i;
      const r = ARENA_ROAD[k];
      setShown(tile.node, !!r);
      if (r) tile.set(t('arena.need', { n: r.tokens }), r.prize, k < a.claimed ? 'done' : a.tokens >= r.tokens ? 'ready' : 'locked');
    });
    const next = ARENA_ROAD[a.claimed];
    setShown(this.claimBtn.node, !!next && a.tokens >= next.tokens);
  }
}

// ------------------------------------------------------------------ collections

export class CollectionPopup extends Popup {
  private readonly rows: { heads: Node[]; locks: Node[]; btn: UiButton; done: Node; req: Label }[] = [];

  constructor(parent: Node, host: PopupHost) {
    super('Collection', parent, t('tab.collection'), 1240, 720, host);
    COLLECTIONS.forEach((c, i) => {
      const n = makeNode('Set' + i, this.body, 1120, 120);
      n.setPosition(0, 215 - i * 135);
      block(makeGraphics('Bg', n), 1120, 118, { top: hex('#5B6B8C'), mid: hex('#46546F'), low: hex('#2C3548') }, 14, 5);
      caption(n, t(`coll.${i}`), 28, 240).node.setPosition(-430, 20);
      const req = caption(n, '', 22, 240, hex('#D8E2FF'));
      req.node.setPosition(-430, -22);
      const heads: Node[] = [];
      const locks: Node[] = [];
      const step = c.looks.length > 4 ? 62 : 90;
      c.looks.forEach((look, k) => {
        const h = makeNode('H', n);
        h.setPosition(-250 + k * step, 0);
        h.setScale(c.looks.length > 4 ? 0.62 : 0.85, c.looks.length > 4 ? 0.62 : 0.85);
        makeHead(h, Looks[look], 1);
        heads.push(h);
        const lk = icon('lock', n, 34);
        lk.setPosition(-250 + k * step + 22, -26);
        locks.push(lk);
      });
      const look = prizeLook(c.prize);
      icon(look.icon, n, 80).setPosition(300, 0);
      if (c.prize.pack === undefined) caption(n, look.text, 28, 120, look.icon === 'gem' ? Kit.gem : Kit.coin).node.setPosition(380, 0);
      const btn = textButton(this.group, n, t('btn.collect'), 140, 64, Tones.lime, () => this.give(claimCollection(this.host.profile(), i)));
      btn.node.setPosition(480, 0);
      const done = icon('medal', n, 70);
      done.setPosition(480, 0);
      this.rows.push({ heads, locks, btn, done, req });
    });
  }

  refresh(): void {
    const p = this.host.profile();
    COLLECTIONS.forEach((c, i) => {
      const r = this.rows[i];
      c.looks.forEach((look, k) => {
        const ok = owns(p, look) && charLevel(p, look) >= c.minLevel;
        setShown(r.locks[k], !ok);
        r.heads[k].setScale(r.heads[k].scale.x, r.heads[k].scale.y);
      });
      r.req.string = t('coll.req', { n: c.minLevel });
      const taken = (p.collections ?? []).includes(i);
      setShown(r.btn.node, !taken && collectionDone(p, i));
      setShown(r.done, taken);
    });
  }
}

// ------------------------------------------------------------------ news

export class NewsPopup extends Popup {
  constructor(parent: Node, host: PopupHost) {
    super('News', parent, t('lobby.news'), 1100, 680, host);
    const items: [IconName, string][] = [
      ['powers', 'news.1'],
      ['arena', 'news.2'],
      ['pass', 'news.3'],
    ];
    items.forEach(([ic, key], i) => {
      const n = makeNode('News' + i, this.body, 1000, 150);
      n.setPosition(0, 175 - i * 170);
      block(makeGraphics('Bg', n), 1000, 150, { top: hex('#FFFFFF'), mid: hex('#F1F4F9'), low: hex('#C9D1DE') }, 16, 5);
      icon(ic, n, 120).setPosition(-410, 0);
      const title = caption(n, t(`${key}.title`), 32, 760, hex('#E8283C'));
      title.horizontalAlign = Label.HorizontalAlign.LEFT;
      title.enableShadow = false;
      title.outlineWidth = 0;
      title.node.setPosition(30, 34);
      const body = caption(n, t(`${key}.body`), 24, 760, hex('#2E3A52'));
      body.horizontalAlign = Label.HorizontalAlign.LEFT;
      body.enableShadow = false;
      body.outlineWidth = 0;
      body.node.setPosition(30, -18);
    });
  }
  refresh(): void {}
}

/** Used by the lobby to show a red dot on the arena when there is something to take. */
export function arenaBadge(p: Parameters<typeof arena>[0]): boolean {
  const a = arena(p);
  const next = ARENA_ROAD[a.claimed];
  return !!next && a.tokens >= next.tokens;
}

