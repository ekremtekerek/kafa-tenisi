import { Graphics, Label, Node } from 'cc';
import { t } from '../../i18n/i18n';
import type { Prize } from '../../meta/daily';
import {
  ACHIEVEMENTS,
  CAREER,
  LEAGUES,
  POINTS_PER_TIER,
  SEASON_TIERS,
  achievementPrize,
  claimSeason,
  leagueOf,
  seasonEndsAt,
  seasonPrize,
  tiersReached,
  STADIUMS,
  stadiumFor,
} from '../../meta/progress';
import { type IconName, hex, icon, makeGraphics, makeNode, setShown } from '../draw';
import { PRODUCTS } from '../../platform/store';
import { claimAchievement, claimCareer, claimLeague, saveProfile, season, statValue, totalPower } from '../profile';
import { Popup, type PopupHost, prizeLook } from './DailyPopups';
import { Kit, Tones, block, caption, textButton } from './kit';
import { type UiButton, progressBar } from './widgets';

export type TileState = 'locked' | 'ready' | 'done';

const TW = 150;
const TH = 190;
const PER_PAGE = 6;

/** One reward tile: header text, prize art, state (lock / glow / tick). */
export class Tile {
  readonly node: Node;
  private readonly head: Label;
  private readonly art: Node;
  private readonly amount: Label;
  private readonly glow: Graphics;
  private readonly shade: Graphics;
  private readonly tick: Node;
  private readonly lock: Node;

  constructor(parent: Node, tone = { top: hex('#7FA8FF'), mid: hex('#4F7DEB'), low: hex('#2E4FA8') }) {
    this.node = makeNode('Tile', parent, TW, TH);
    this.glow = makeGraphics('Glow', this.node);
    block(makeGraphics('Bg', this.node), TW, TH, tone, 14, 5);
    // Leaves room for the lock badge in the top-right corner.
    this.head = caption(this.node, '', 24, TW - 56);
    this.head.node.setPosition(-18, TH / 2 - 22);
    this.art = makeNode('Art', this.node);
    this.art.setPosition(0, 6);
    this.amount = caption(this.node, '', 28, TW - 12, Kit.coin);
    this.amount.node.setPosition(0, -TH / 2 + 26);
    this.shade = makeGraphics('Shade', this.node);
    this.shade.fillColor = hex('#0B0D12', 140);
    this.shade.roundRect(-TW / 2, -TH / 2, TW, TH, 14);
    this.shade.fill();
    this.tick = makeNode('Tick', this.node);
    const g = makeGraphics('G', this.tick);
    for (const [lw, col] of [
      [22, Kit.outline],
      [12, hex('#7CF04A')],
    ] as const) {
      g.lineWidth = lw;
      g.strokeColor = col;
      g.moveTo(-34, 0);
      g.lineTo(-8, -26);
      g.lineTo(40, 30);
      g.stroke();
    }
    this.lock = icon('lock', this.node, 56);
    this.lock.setPosition(TW / 2 - 24, TH / 2 - 28);
  }

  set(head: string, prize: Prize, state: TileState): void {
    this.head.string = head;
    const look = prizeLook(prize);
    this.art.removeAllChildren();
    icon(look.icon, this.art, prize.pack !== undefined ? 120 : 96);
    this.amount.string = prize.pack !== undefined ? '' : look.text;
    this.amount.color = look.icon === 'gem' ? Kit.gem : Kit.coin;
    setShown(this.shade.node, state === 'done');
    setShown(this.tick, state === 'done');
    setShown(this.lock, state === 'locked');
    this.glow.clear();
    if (state === 'ready') {
      this.glow.fillColor = hex('#B4F45A', 210);
      this.glow.roundRect(-TW / 2 - 12, -TH / 2 - 12, TW + 24, TH + 24, 20);
      this.glow.fill();
    }
  }
}

/** Paging arrows shared by the road popups. */
function arrows(p: Popup & { group: Popup['group'] }, parent: Node, y: number, spanIn: number, go: (d: number) => void): [UiButton, UiButton] {
  // Inside the window's light area, whatever the content width.
  const span = Math.min(spanIn, (p as unknown as { pw: number }).pw - 140);
  const l = textButton(p.group, parent, '<', 70, 90, Tones.amber, () => go(-1));
  l.node.setPosition(-span / 2, y);
  const r = textButton(p.group, parent, '>', 70, 90, Tones.amber, () => go(1));
  r.node.setPosition(span / 2, y);
  return [l, r];
}

export interface RoadItem {
  head: string;
  prize: Prize;
  state: TileState;
}

/** A horizontal reward road (league tiers, career): pages of tiles + one claim button. */
export abstract class RoadPopup extends Popup {
  private readonly tiles: Tile[] = [];
  private readonly claimBtn: UiButton;
  protected readonly info: Label;
  private readonly prev: UiButton;
  private readonly next: UiButton;
  private page = 0;

  constructor(name: string, parent: Node, title: string, host: PopupHost, art: IconName) {
    super(name, parent, title, 1240, 640, host);
    icon(art, this.body, 150).setPosition(-480, 190);
    this.info = caption(this.body, '', 36, 700, hex('#2E3A52'));
    this.info.enableShadow = false;
    this.info.outlineWidth = 0;
    this.info.node.setPosition(40, 190);
    for (let i = 0; i < PER_PAGE; i++) {
      const tile = new Tile(this.body);
      tile.node.setPosition((i - (PER_PAGE - 1) / 2) * (TW + 20), 0);
      this.tiles.push(tile);
    }
    [this.prev, this.next] = arrows(this, this.body, 0, PER_PAGE * (TW + 20) + 60, (d) => this.turn(d));
    this.claimBtn = textButton(this.group, this.body, t('btn.collect'), 300, 84, Tones.lime, () => this.doClaim());
    this.claimBtn.node.setPosition(0, -190);
  }

  protected abstract items(): RoadItem[];
  protected abstract claim(): Prize | null;
  protected abstract header(): string;

  private doClaim(): void {
    this.give(this.claim());
  }

  open(): void {
    // Jump to the page with the first unfinished tile.
    const first = Math.max(0, this.items().findIndex((i) => i.state !== 'done'));
    this.page = Math.floor(first / PER_PAGE);
    super.open();
  }

  private turn(d: number): void {
    const pages = Math.ceil(this.items().length / PER_PAGE);
    this.page = Math.max(0, Math.min(pages - 1, this.page + d));
    this.refresh();
  }

  refresh(): void {
    const items = this.items();
    this.info.string = this.header();
    this.tiles.forEach((tile, i) => {
      const it = items[this.page * PER_PAGE + i];
      setShown(tile.node, !!it);
      if (it) tile.set(it.head, it.prize, it.state);
    });
    const pages = Math.ceil(items.length / PER_PAGE);
    setShown(this.prev.node, this.page > 0);
    setShown(this.next.node, this.page < pages - 1);
    setShown(this.claimBtn.node, items.some((i) => i.state === 'ready'));
  }
}

export class LeaguePopup extends RoadPopup {
  constructor(parent: Node, host: PopupHost) {
    super('League', parent, t('league.title'), host, 'league');
  }
  protected items(): RoadItem[] {
    const p = this.host.profile();
    const cur = leagueOf(p.trophies);
    const taken = p.leagueClaimed ?? 0;
    return LEAGUES.slice(1).map((l, i) => ({
      head: t(`league.${i + 1}`),
      prize: l.prize,
      state: i + 1 <= taken ? 'done' : i + 1 <= cur ? 'ready' : 'locked',
    }));
  }
  protected claim(): Prize | null {
    return claimLeague(this.host.profile());
  }
  protected header(): string {
    const p = this.host.profile();
    // Current stadium, and what opens the next one.
    const tier = stadiumFor(p.trophies, p.level);
    const next = STADIUMS[tier + 1];
    const nextText = next ? ` · ${t('stadium.next', { name: t(`stadium.${tier + 1}`), league: t(`league.${next.league}`), lvl: next.level })}` : '';
    return `${t(`league.${leagueOf(p.trophies)}`)} · ${t('league.trophies', { n: p.trophies })} · ${t(`stadium.${tier}`)}${nextText}`;
  }
}

export class CareerPopup extends RoadPopup {
  constructor(parent: Node, host: PopupHost) {
    super('Career', parent, t('tab.career'), host, 'career');
  }
  protected items(): RoadItem[] {
    const p = this.host.profile();
    const power = totalPower(p);
    const taken = p.career ?? 0;
    return CAREER.map((c, i) => ({ head: t('career.power', { n: c.power }), prize: c.prize, state: i < taken ? 'done' : power >= c.power ? 'ready' : 'locked' }));
  }
  protected claim(): Prize | null {
    return claimCareer(this.host.profile());
  }
  protected header(): string {
    return t('career.total', { n: totalPower(this.host.profile()) });
  }
}

/** Days + hours left, e.g. "12g 5s" style via the locale's short units. */
export function daysLeft(ms: number): string {
  const h = Math.max(0, Math.floor(ms / 3_600_000));
  return t('time.dh', { d: Math.floor(h / 24), h: h % 24 });
}

export class SeasonPopup extends Popup {
  private readonly free: Tile[] = [];
  private readonly prem: Tile[] = [];
  private readonly heads: Label[] = [];
  private readonly bar: { node: Node; set: (t: number) => void };
  private readonly barText: Label;
  private readonly ends: Label;
  private readonly claimFree: UiButton;
  private readonly claimPrem: UiButton;
  private readonly activate: UiButton;
  private readonly prev: UiButton;
  private readonly next: UiButton;
  private page = 0;

  constructor(parent: Node, host: PopupHost) {
    super('Season', parent, t('lobby.season'), 1300, 700, host);
    icon('pass', this.body, 130).setPosition(-540, 250);
    this.ends = caption(this.body, '', 28, 500, hex('#2E3A52'));
    this.ends.enableShadow = false;
    this.ends.outlineWidth = 0;
    this.ends.node.setPosition(-200, 270);
    this.bar = progressBar(this.body, 420, 34, Kit.xp);
    this.bar.node.setPosition(-200, 228);
    this.barText = caption(this.bar.node, '', 22, 400);
    const rowY = [95, -125];
    for (let i = 0; i < PER_PAGE; i++) {
      const x = (i - (PER_PAGE - 1) / 2) * (TW + 16) + 60;
      const f = new Tile(this.body);
      f.node.setPosition(x, rowY[0]);
      this.free.push(f);
      const p = new Tile(this.body, { top: hex('#FFE07A'), mid: hex('#F0B21A'), low: hex('#B07000') });
      p.node.setPosition(x, rowY[1]);
      this.prem.push(p);
      const h = caption(this.body, '', 26, 100, Kit.amber);
      h.node.setPosition(x, -15);
      this.heads.push(h);
    }
    caption(this.body, t('season.free').toLocaleUpperCase(), 26, 150).node.setPosition(-560, rowY[0]);
    caption(this.body, t('season.premium').toLocaleUpperCase(), 26, 150, Kit.amber).node.setPosition(-560, rowY[1]);
    [this.prev, this.next] = arrows(this, this.body, -15, PER_PAGE * (TW + 16) + 170, (d) => this.turn(d));
    this.prev.node.setPosition(-500 + 60, -15);
    this.claimFree = textButton(this.group, this.body, t('btn.collect'), 200, 64, Tones.lime, () => this.claim(false));
    this.claimFree.node.setPosition(400, 260);
    this.claimPrem = textButton(this.group, this.body, t('btn.collect'), 200, 64, Tones.amber, () => this.claim(true));
    this.claimPrem.node.setPosition(400, 260);
    this.activate = textButton(this.group, this.body, t('season.activate'), 300, 64, Tones.amber, () => void this.buyPass());
    this.activate.node.setPosition(400, 260);
  }

  private async buyPass(): Promise<void> {
    const r = await this.host.buy(PRODUCTS.goldpass);
    if (r === 'error') this.say(t('offer.error'));
    this.refresh();
  }

  private claim(premium: boolean): void {
    const p = this.host.profile();
    const prize = claimSeason(season(p), premium);
    saveProfile(p);
    this.give(prize);
  }

  open(): void {
    const s = season(this.host.profile());
    this.page = Math.floor(Math.min(s.free, SEASON_TIERS - 1) / PER_PAGE);
    super.open();
  }

  private turn(d: number): void {
    this.page = Math.max(0, Math.min(Math.ceil(SEASON_TIERS / PER_PAGE) - 1, this.page + d));
    this.refresh();
  }

  refresh(): void {
    const s = season(this.host.profile());
    const reached = tiersReached(s);
    this.title.string = `${t('lobby.season').toLocaleUpperCase()} · ${t('season.n', { n: s.id })}`;
    this.ends.string = t('season.ends', { t: daysLeft(seasonEndsAt(Date.now()) - Date.now()) });
    const within = reached >= SEASON_TIERS ? POINTS_PER_TIER : s.points % POINTS_PER_TIER;
    this.bar.set(within / POINTS_PER_TIER);
    this.barText.string = `${t('season.tier', { n: Math.min(SEASON_TIERS, reached + 1) })} · ${within}/${POINTS_PER_TIER}`;
    for (let i = 0; i < PER_PAGE; i++) {
      const tier = this.page * PER_PAGE + i;
      const on = tier < SEASON_TIERS;
      setShown(this.free[i].node, on);
      setShown(this.prem[i].node, on);
      setShown(this.heads[i].node, on);
      if (!on) continue;
      this.heads[i].string = String(tier + 1);
      const st = (claimed: number, open: boolean): TileState => (tier < claimed ? 'done' : tier < reached && open ? 'ready' : 'locked');
      this.free[i].set('', seasonPrize(tier, false), st(s.free, true));
      this.prem[i].set('', seasonPrize(tier, true), st(s.premium, s.hasPremium));
    }
    setShown(this.prev.node, this.page > 0);
    setShown(this.next.node, (this.page + 1) * PER_PAGE < SEASON_TIERS);
    const freeReady = s.free < reached;
    const premReady = s.hasPremium && s.premium < reached;
    setShown(this.claimFree.node, freeReady);
    setShown(this.claimPrem.node, !freeReady && premReady);
    setShown(this.activate.node, !freeReady && !premReady && !s.hasPremium);
    const price = this.host.price(PRODUCTS.goldpass);
    this.activate.label.string = price ? `${t('season.activate')} · ${price}` : t('season.activate');
  }
}

export class AchievementsPopup extends Popup {
  private readonly rows: { name: Label; bar: { set: (t: number) => void }; prog: Label; stars: Graphics; prize: Label; btn: UiButton; done: Node }[] = [];
  private readonly prev: UiButton;
  private readonly next: UiButton;
  private page = 0;
  private static readonly ROWS = 4;

  /** `playGames`: opens Google Play Games' achievement list (Android only). */
  constructor(parent: Node, host: PopupHost, playGames: (() => void) | null = null) {
    super('Achievements', parent, t('ach.title'), 1100, 660, host);
    if (playGames) textButton(this.group, this.panel, 'Play Games', 220, 58, Tones.lime, playGames).node.setPosition(-1100 / 2 + 140, 660 / 2 - 52);
    for (let i = 0; i < AchievementsPopup.ROWS; i++) {
      const n = makeNode('Ach' + i, this.body, 900, 100);
      n.setPosition(0, 165 - i * 112);
      block(makeGraphics('Bg', n), 900, 96, { top: hex('#5B6B8C'), mid: hex('#46546F'), low: hex('#2C3548') }, 14, 5);
      icon('medal', n, 84).setPosition(-400, 0);
      const name = caption(n, '', 30, 380);
      name.node.setPosition(-150, 22);
      const bar = progressBar(n, 380, 26, Kit.lime);
      bar.node.setPosition(-150, -20);
      const prog = caption(bar.node, '', 22, 300);
      const stars = makeGraphics('Stars', n);
      stars.node.setPosition(120, 0);
      const prize = caption(n, '', 30, 120, Kit.gem);
      prize.node.setPosition(230, 0);
      icon('gem', n, 50).setPosition(185, 0);
      const btn = textButton(this.group, n, t('btn.collect'), 140, 64, Tones.lime, () => this.claimRow(i));
      btn.node.setPosition(370, 0);
      const done = makeNode('Done', n);
      done.setPosition(370, 0);
      const g = makeGraphics('Tick', done);
      for (const [lw, col] of [
        [20, Kit.outline],
        [11, hex('#7CF04A')],
      ] as const) {
        g.lineWidth = lw;
        g.strokeColor = col;
        g.moveTo(-26, 0);
        g.lineTo(-6, -20);
        g.lineTo(30, 22);
        g.stroke();
      }
      this.rows.push({ name, bar, prog, stars, prize, btn, done });
    }
    [this.prev, this.next] = arrows(this, this.body, 0, 1060, (d) => this.turn(d));
  }

  private turn(d: number): void {
    const pages = Math.ceil(ACHIEVEMENTS.length / AchievementsPopup.ROWS);
    this.page = Math.max(0, Math.min(pages - 1, this.page + d));
    this.refresh();
  }

  private claimRow(i: number): void {
    this.give(claimAchievement(this.host.profile(), this.page * AchievementsPopup.ROWS + i));
  }

  refresh(): void {
    const p = this.host.profile();
    this.rows.forEach((r, i) => {
      const a = ACHIEVEMENTS[this.page * AchievementsPopup.ROWS + i];
      const nodeOf = r.name.node.parent!;
      setShown(nodeOf, !!a);
      if (!a) return;
      const k = p.ach?.[a.id] ?? 0;
      const finished = k >= a.steps.length;
      const goal = a.steps[Math.min(k, a.steps.length - 1)];
      const v = statValue(p, a.id);
      r.name.string = t(`ach.${a.id}`, { n: goal });
      r.bar.set(finished ? 1 : v / goal);
      r.prog.string = finished ? t('chars.max') : `${Math.min(v, goal)}/${goal}`;
      r.prize.string = finished ? '' : `+${achievementPrize(k).gems}`;
      setShown(r.btn.node, !finished && v >= goal);
      setShown(r.done, finished);
      // Stars: steps completed.
      r.stars.clear();
      for (let s = 0; s < a.steps.length; s++) {
        r.stars.fillColor = Kit.outline;
        r.stars.circle(-30 + s * 20, 0, 9);
        r.stars.fill();
        r.stars.fillColor = s < k ? Kit.amber : hex('#5A6170');
        r.stars.circle(-30 + s * 20, 0, 6);
        r.stars.fill();
      }
    });
    const pages = Math.ceil(ACHIEVEMENTS.length / AchievementsPopup.ROWS);
    setShown(this.prev.node, this.page > 0);
    setShown(this.next.node, this.page < pages - 1);
  }
}
