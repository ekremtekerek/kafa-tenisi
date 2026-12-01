import { Graphics, Label, Node, UITransform, tween } from 'cc';
import { t } from '../../i18n/i18n';
import { FP, HEAD_OY } from '../../sim/constants';
import { type CharacterNodes, Looks, makeCharacter, makeHead } from '../character';
import { type IconName, backdrop, hex, icon, makeGraphics, makeNode, setShown } from '../draw';
import { paintLobby } from '../lobby';
import { COLLECTIONS, EVENT_STEPS } from '../../meta/content';
import { arenaBadge } from './ContentPopups';
import { accDef } from '../../meta/accessories';
import { kitColor } from '../gearfx';
import { flagNode, setFlag } from '../flags';
import { type Profile, wear, collectionDone, weeklyEvent, claimableAchievement, claimableCareer, claimableLeague, daily, login, season, xpForLevel } from '../profile';
import { tiersReached } from '../../meta/progress';
import { type Frame, Screen, popIn, pulse } from './screen';
import { Kit, Tones, sideButton, badge, block, caption, ctaButton, currencyPill, roundButton, slateButton, textButton } from './kit';
import { COACH_PER_HOUR, FREE_PACKS_PER_DAY, VIDEO_CHEST_GOAL, canClaimBonus, canClaimCalendar, coachCoins, dayKey, msToMidnight } from '../../meta/daily';
import { clock } from './DailyPopups';
import { type UiButton, progressBar } from './widgets';

export type Difficulty = 'easy' | 'normal' | 'hard';

export interface HomeActions {
  online(): void;
  /** Online 2v2 with random mates and opponents (the big card). */
  doubles(): void;
  local(): void;
  characters(): void;
  shop(): void;
  calendar(): void;
  watch(): void;
  quests(): void;
  coach(): void;
  league(): void;
  achievements(): void;
  season(): void;
  /** Weekly / monthly / all-time rankings. */
  ranking(): void;
  career(): void;
  powers(): void;
  settings(): void;
  minigames(): void;
  event(): void;
  arena(): void;
  collection(): void;
  news(): void;
  noAds(): void;
  club(): void;
  inbox(): void;
  /** Choose or change the nickname (tap on the name plate). */
  rename(): void;
}

// Sizes in design px (1080 high). Proportions follow the genre's lobby.
const PILL_H = 52;
const ROUND = 80;
const SIDE_W = 230;
const SIDE_H = 78;
const BAR_W = 178;
const BAR_H = 104;
const CTA_W = 360;
const CTA_H = 128;
const CARD_W = 620;
const CARD_H = 300;
const SMALL_H = 132;

/**
 * Lobby in the genre layout (docs/GORSEL-DIL.md): blurred stadium, currencies
 * on top, offers on the left, rewards on the right, hero on a pedestal in the
 * middle, mode cards right of it, lime PLAY bottom-left and the systems bar.
 * Systems that are not built yet answer "coming soon" (roadmap order).
 */
export class HomeScreen extends Screen {
  private readonly bg: Graphics;
  private readonly painted: Node | null;
  private hero: CharacterNodes;
  private heroLook = 0;
  private readonly center: Node;
  private readonly plateName: Label;
  private readonly plateFlag: Node;
  private readonly top: Node;
  private readonly levelNode: Node;
  private readonly levelNum: Label;
  private readonly xpBar: { node: Node; set: (t: number) => void };
  private readonly xpText: Label;
  private readonly coins: { node: Node; value: Label; width: number };
  private readonly gems: { node: Node; value: Label; width: number };
  private readonly trophies: { node: Node; value: Label; width: number };
  private readonly rounds: UiButton[] = [];
  private readonly leftCol: UiButton[] = [];
  private readonly rightCol: UiButton[] = [];
  private readonly bar: UiButton[] = [];
  private readonly cta: UiButton;
  private readonly streak: Node;
  private readonly modeCard: UiButton;
  private readonly smallCards: UiButton[] = [];
  private readonly toast: Label;
  private streakChecks: Node[] = [];
  private badges!: Record<'calendar' | 'watch' | 'quests' | 'coach' | 'career' | 'medal' | 'league' | 'season' | 'event' | 'arena' | 'mini' | 'coll' | 'gift', Node>;
  private time = 0;

  constructor(parent: Node, actions: HomeActions) {
    super('Home', parent);
    const soon = () => this.showToast(t('ui.soon'));
    this.bg = makeGraphics('Lobby', this.root);
    this.painted = backdrop('lobbyblur', this.root) ?? backdrop('lobby', this.root);

    // Hero on a pedestal with a name plate.
    this.center = makeNode('Center', this.root);
    pedestal(this.center);
    this.hero = makeCharacter(this.center, Looks[0], 1, 'Hero');
    this.hero.root.setScale(2.6, 2.6);
    this.hero.root.setPosition(0, 26);
    const plate = makeNode('Plate', this.center, 300, 64);
    plate.setPosition(0, -36);
    const pg = makeGraphics('Bg', plate);
    pg.fillColor = hex('#9AA3B5');
    pg.roundRect(-158, -36, 316, 72, 10);
    pg.fill();
    pg.fillColor = Kit.outline;
    pg.roundRect(-148, -28, 296, 56, 7);
    pg.fill();
    this.plateName = caption(plate, '', 30, 230);
    this.plateName.node.setPosition(18, 0);
    this.plateFlag = flagNode(plate, '', 30);
    this.plateFlag.setPosition(-118, 0);
    // Tapping the hero opens the characters screen (genre habit).
    this.group.add({ node: this.center, face: this.center, label: this.plateName, w: 380, h: 420, enabled: true, onTap: () => actions.characters() });
    // ...except the name plate itself: change the nickname (added later = checked first).
    this.group.add({ node: plate, face: plate, label: this.plateName, w: 316, h: 72, enabled: true, onTap: () => actions.rename() });

    // Top bar: level, currencies, round buttons.
    this.top = makeNode('Top', this.root);
    this.levelNode = makeNode('Level', this.top, 300, PILL_H);
    this.xpBar = progressBar(this.levelNode, 230, PILL_H - 14, Kit.xp);
    this.xpBar.node.setPosition(40, 0);
    this.xpText = caption(this.levelNode, '', 24, 220);
    this.xpText.node.setPosition(46, 0);
    icon('star', this.levelNode, 96).setPosition(-92, 2);
    this.levelNum = caption(this.levelNode, '1', 34, 70);
    this.levelNum.node.setPosition(-92, -2);
    this.coins = currencyPill(this.group, this.top, 'coin', Kit.coin, 300, PILL_H, () => actions.shop());
    this.gems = currencyPill(this.group, this.top, 'gem', Kit.gem, 250, PILL_H, () => actions.shop());
    this.trophies = currencyPill(this.group, this.top, 'trophy', hex('#FFFFFF'), 220, PILL_H, null);
    // The trophy pill opens the leagues.
    this.group.add({ node: this.trophies.node, face: this.trophies.node, label: this.trophies.value, w: 250, h: PILL_H + 20, enabled: true, onTap: () => actions.league() });
    const roundGo: Record<'gift' | 'medal' | 'gear', () => void> = { gift: () => actions.inbox(), medal: () => actions.achievements(), gear: () => actions.settings() };
    for (const n of ['gift', 'medal', 'gear'] as const) this.rounds.push(roundButton(this.group, this.top, n, ROUND, roundGo[n]));

    // Left: offers. Right: rewards and social.
    const side = (name: IconName, key: string, go: () => void = soon) => sideButton(this.group, this.root, name, t(key), SIDE_W, SIDE_H, go);
    this.leftCol.push(side('noads', 'lobby.noAds', () => actions.noAds()), side('crown', 'lobby.clubCard', () => actions.club()), side('shop', 'tab.shop', () => actions.shop()), side('event', 'lobby.event', () => actions.event()), side('arena', 'arena.title', () => actions.arena()));
    this.rightCol.push(side('calendar', 'lobby.daily', () => actions.calendar()), side('video', 'lobby.watch', () => actions.watch()), side('news', 'lobby.news', () => actions.news()), side('league', 'lobby.ranking', () => actions.ranking()));

    // Mode cards: online 2v2 (big), playing with friends and the season (small).
    this.modeCard = this.makeModeCard(() => actions.doubles());
    this.smallCards.push(this.makeSmallCard('friends', t('lobby.friends'), () => actions.local()));
    this.smallCards.push(this.makeSmallCard('pass', t('lobby.season'), () => actions.season()));

    // Bottom-left: win streak strip + PLAY.
    this.streak = makeNode('Streak', this.root);
    this.streakChecks = streakStrip(this.streak);
    this.group.add({ node: this.streak, face: this.streak, label: this.plateName, w: 330, h: 80, enabled: true, onTap: () => this.showToast(t('streak.hint', { t: clock(msToMidnight(Date.now())) })) });
    this.cta = ctaButton(this.group, this.root, 'play', t('tab.play'), CTA_W, CTA_H, () => actions.online());
    pulse(this.cta.face, 0.025, 1.4);

    // Systems bar.
    const sys: [IconName, string][] = [
      ['cards', 'tab.characters'],
      ['powers', 'tab.powers'],
      ['quests', 'tab.quests'],
      ['wheel', 'tab.minigames'],
      ['coach', 'tab.coach'],
      ['team', 'tab.team'],
      ['album', 'tab.collection'],
      ['career', 'tab.career'],
    ];
    const go: Partial<Record<IconName, () => void>> = { cards: () => actions.characters(), team: () => actions.local(), quests: () => actions.quests(), coach: () => actions.coach(), career: () => actions.career(), powers: () => actions.powers(), wheel: () => actions.minigames(), album: () => actions.collection() };
    for (const [n, key] of sys) this.bar.push(slateButton(this.group, this.root, n, t(key), BAR_W, BAR_H, go[n] ?? soon, 104, 26));
    // Real badges: something waiting to be collected.
    this.badges = {
      calendar: badge(this.rightCol[0].face, SIDE_W / 2 - 8, SIDE_H / 2 - 4, '!'),
      watch: badge(this.rightCol[1].face, SIDE_W / 2 - 8, SIDE_H / 2 - 4, '!'),
      quests: badge(this.bar[2].face, BAR_W / 2 - 10, BAR_H / 2 - 6, '!'),
      coach: badge(this.bar[4].face, BAR_W / 2 - 10, BAR_H / 2 - 6, '!'),
      career: badge(this.bar[7].face, BAR_W / 2 - 10, BAR_H / 2 - 6, '!'),
      medal: badge(this.rounds[1].face, ROUND / 2 - 4, ROUND / 2 - 4, '!', Kit.alert, 34),
      gift: badge(this.rounds[0].face, ROUND / 2 - 4, ROUND / 2 - 4, '!', Kit.alert, 34),
      league: badge(this.trophies.node, 110, PILL_H / 2, '!', Kit.alert, 34),
      season: badge(this.smallCards[1].face, (CARD_W - 20) / 4 - 10, SMALL_H / 2 - 6, '!'),
      event: badge(this.leftCol[3].face, SIDE_W / 2 - 8, SIDE_H / 2 - 4, '!'),
      arena: badge(this.leftCol[4].face, SIDE_W / 2 - 8, SIDE_H / 2 - 4, '!'),
      mini: badge(this.bar[3].face, BAR_W / 2 - 10, BAR_H / 2 - 6, '!'),
      coll: badge(this.bar[6].face, BAR_W / 2 - 10, BAR_H / 2 - 6, '!'),
    };

    this.toast = caption(this.root, '', 40, 900, Kit.amber);
    setShown(this.toast.node, false);
  }

  private makeModeCard(onTap: () => void): UiButton {
    const b = textButton(this.group, this.root, '', CARD_W, CARD_H, Tones.slate, onTap);
    const art = makeGraphics('Art', b.face);
    // Inner teal arena panel with light shafts.
    const iw = CARD_W - 28;
    const ih = CARD_H - 28;
    art.fillColor = hex('#0F5E63');
    art.roundRect(-iw / 2, -ih / 2, iw, ih, 12);
    art.fill();
    art.fillColor = hex('#17858A');
    art.roundRect(-iw / 2, -ih / 2, iw, ih * 0.5, 12);
    art.fill();
    art.fillColor = hex('#FFFFFF', 22);
    for (let i = 0; i < 6; i++) {
      const x0 = -iw / 2 + 30 + i * 100;
      art.moveTo(x0, ih / 2);
      art.lineTo(x0 + 50, ih / 2);
      art.lineTo(x0 - 10, -ih / 2);
      art.lineTo(x0 - 60, -ih / 2);
      art.close();
    }
    art.fill();
    // Two teams of two heads (back heads smaller, behind).
    for (const [x, y, s, look, face] of [
      [-262, 52, 1.55, Looks[2], 1],
      [-112, 52, 1.55, Looks[3], -1],
      [-215, 18, 1.9, Looks[0], 1],
      [-30, 18, 1.9, Looks[1], -1],
    ] as const) {
      const h = makeNode('Head', b.face);
      h.setPosition(x, y);
      h.setScale(s, s);
      makeHead(h, look, face);
    }
    const vs = caption(b.face, 'VS', 76, 150, Kit.amber);
    vs.node.setPosition(-122, -62);
    vs.node.angle = 8;
    const big = caption(b.face, '2V2', 96, 250, Kit.amber);
    big.node.setPosition(CARD_W / 2 - 150, 70);
    const title = caption(b.face, t('lobby.teamMatch').toLocaleUpperCase(), 40, 250);
    title.node.setPosition(CARD_W / 2 - 150, -10);
    return b;
  }

  private makeSmallCard(iconName: IconName, label: string, onTap: () => void): UiButton {
    const w = (CARD_W - 20) / 2;
    const b = textButton(this.group, this.root, '', w, SMALL_H, Tones.slate, onTap);
    icon(iconName, b.face, SMALL_H * 1.3).setPosition(-w / 2 + 70, 10);
    const c = caption(b.face, label.toLocaleUpperCase(), 34, w - 140);
    c.node.setPosition(52, 0);
    return b;
  }

  private showToast(msg: string): void {
    const n = this.toast.node;
    this.toast.string = msg;
    setShown(n, true);
    popIn(n, 0, 0.7);
    tween(n).delay(1.3).call(() => setShown(n, false)).start();
  }

  setProfile(p: Profile): void {
    const d = daily(p);
    this.streakChecks.forEach((c, i) => setShown(c, i < d.streakWins));
    const now = Date.now();
    setShown(this.badges.calendar, canClaimCalendar(login(p), dayKey(now)));
    setShown(this.badges.watch, d.freePacks < FREE_PACKS_PER_DAY || (d.videos >= VIDEO_CHEST_GOAL && !d.chestOpened));
    setShown(this.badges.quests, d.quests.some((q) => !q.claimed && q.prog >= q.goal) || canClaimBonus(d));
    setShown(this.badges.coach, coachCoins(p.coachSince ?? now, now) >= COACH_PER_HOUR);
    setShown(this.badges.career, claimableCareer(p));
    setShown(this.badges.gift, (p.inbox?.length ?? 0) > 0);
    setShown(this.badges.medal, claimableAchievement(p) >= 0);
    setShown(this.badges.league, claimableLeague(p) >= 0);
    const ev = weeklyEvent(p);
    setShown(this.badges.event, !!EVENT_STEPS[ev.claimed] && ev.matches >= EVENT_STEPS[ev.claimed].matches);
    setShown(this.badges.arena, arenaBadge(p));
    setShown(this.badges.mini, !d.wheelFree);
    setShown(this.badges.coll, COLLECTIONS.some((_, i) => collectionDone(p, i) && !(p.collections ?? []).includes(i)));
    const ss = season(p);
    setShown(this.badges.season, ss.free < tiersReached(ss) || (ss.hasPremium && ss.premium < tiersReached(ss)));
    if (p.look !== this.heroLook) {
      // Rebuild the hero for the selected character (keeps its place in the tree).
      const idx = this.hero.root.getSiblingIndex();
      this.hero.root.destroy();
      this.hero = makeCharacter(this.center, Looks[p.look % Looks.length], 1, 'Hero');
      this.hero.root.setSiblingIndex(idx);
      this.hero.root.setPosition(0, 26);
      this.heroLook = p.look;
    }
    this.plateName.string = p.name;
    setFlag(this.plateFlag, p.cc);
    const gl = wear(p).glasses;
    this.hero.setGlasses(gl ? accDef(gl)?.n ?? 0 : 0);
    const kt = wear(p).kit;
    this.hero.setKit(kitColor(kt ? accDef(kt)?.n ?? 0 : 0));
    this.levelNum.string = String(p.level);
    const need = xpForLevel(p.level);
    this.xpBar.set(p.xp / need);
    this.xpText.string = `${p.xp}/${need}`;
    this.coins.value.string = p.coins.toLocaleString();
    this.gems.value.string = p.gems.toLocaleString();
    this.trophies.value.string = p.trophies.toLocaleString();
  }

  show(): void {
    super.show();
    // Pop the faces, not the laid-out nodes (popIn resets scale to 1).
    popIn(this.modeCard.face, 0.05, 0.85);
  }

  /** Idle animation (render-only): breathing hero. */
  update(dt: number): void {
    this.time += dt;
    const k = Math.sin(this.time * 2.2);
    this.hero.root.setScale(2.6 + k * 0.03, 2.6 - k * 0.03);
    this.hero.head.setPosition(0, HEAD_OY / FP + Math.sin(this.time * 2.2 + 0.6) * 2.5);
  }

  layout(f: Frame): void {
    const { w, h } = f;
    if (this.painted) {
      const s = Math.max(w / 2048, h / 1152);
      this.painted.getComponent(UITransform)!.setContentSize(2048 * s, 1152 * s);
      this.painted.setPosition(0, 0);
      this.bg.clear();
    } else {
      paintLobby(this.bg, w, h);
    }
    const sw = f.right - f.left;
    // Everything scales with the safe width on narrow screens.
    const k = Math.min(1, sw / 2150);

    // Top row (positions in unscaled units inside the scaled row).
    this.top.setPosition(0, f.top - 52 * k);
    this.top.setScale(k, k);
    const L = f.left / k;
    const R = f.right / k;
    this.levelNode.setPosition(L + 170, 0);
    let x = L + 400;
    for (const c of [this.coins, this.gems, this.trophies]) {
      c.node.setPosition(x + c.width / 2 + 30, 0);
      x += c.width + 70;
    }
    this.rounds.forEach((b, i) => b.node.setPosition(R - ROUND / 2 - 10 - (this.rounds.length - 1 - i) * (ROUND + 22), 0));

    // Side columns.
    // Fixed-height rows with a clear gap between them.
    const colTop = f.top - 150 * k;
    const step = (SIDE_H + 24) * k;
    this.leftCol.forEach((b, i) => {
      b.node.setScale(k, k);
      b.node.setPosition(f.left + (SIDE_W / 2 + 18) * k, colTop - i * step);
    });
    this.rightCol.forEach((b, i) => {
      b.node.setScale(k, k);
      b.node.setPosition(f.right - (SIDE_W / 2 + 18) * k, colTop - i * step);
    });

    // Bottom: PLAY + systems bar.
    const by = f.bottom + (BAR_H / 2 + 20) * k;
    this.cta.node.setScale(k, k);
    this.cta.node.setPosition(f.left + (CTA_W / 2 + 20) * k, f.bottom + (CTA_H / 2 + 22) * k);
    this.streak.setScale(k, k);
    this.streak.setPosition(f.left + (CTA_W / 2 + 20) * k, f.bottom + (CTA_H + 90) * k);
    const barL = f.left + (CTA_W + 50) * k;
    const avail = f.right - 14 * k - barL;
    const n = this.bar.length;
    const gap = 22 * k;
    const bw = Math.min(BAR_W * k, (avail - gap * (n - 1)) / n);
    const bs = bw / BAR_W;
    this.bar.forEach((b, i) => {
      b.node.setScale(bs, bs);
      b.node.setPosition(barL + bw / 2 + i * (bw + gap), by);
    });

    // Middle band between the columns: hero left-centre, mode cards right.
    const midL = f.left + (SIDE_W + 40) * k;
    const midR = f.right - (SIDE_W + 40) * k;
    const midW = midR - midL;
    const cs = Math.min(k, (midW * 0.56) / CARD_W);
    // Centre the card stack between the bars on tall screens (tablets).
    const lo = by + (BAR_H / 2 + 40) * k;
    const hi = f.top - 130 * k;
    const stack = (SMALL_H + 50 + CARD_H) * cs;
    const midY = lo + Math.max(0, (hi - lo - stack) / 2);
    const cardX = midR - (CARD_W / 2) * cs;
    const cardY = midY + (SMALL_H + 50 + CARD_H / 2) * cs;
    this.modeCard.node.setScale(cs, cs);
    this.modeCard.node.setPosition(cardX, cardY);
    const sw2 = (CARD_W - 20) / 2;
    this.smallCards.forEach((b, i) => {
      b.node.setScale(cs, cs);
      b.node.setPosition(cardX + (i === 0 ? -1 : 1) * (sw2 / 2 + 10) * cs, midY + (SMALL_H / 2 + 10) * cs);
    });
    const heroX = midL + (midW - CARD_W * cs) / 2;
    this.center.setScale(k, k);
    this.center.setPosition(heroX, midY + 110 * k);
    this.toast.node.setPosition(0, 40);
  }
}

/** Grey stone-and-steel pedestal (top face + front band). */
function pedestal(parent: Node): void {
  const g = makeGraphics('Pedestal', parent);
  const r = 190;
  g.fillColor = Kit.outline;
  g.roundRect(-r - 6, -60, (r + 6) * 2, 96, 26);
  g.fill();
  g.fillColor = hex('#5C6270');
  g.roundRect(-r, -54, r * 2, 84, 22);
  g.fill();
  g.fillColor = hex('#777E8E');
  g.roundRect(-r, -10, r * 2, 40, 18);
  g.fill();
  g.fillColor = Kit.outline;
  g.ellipse(0, 30, r + 6, 46);
  g.fill();
  g.fillColor = hex('#A9B0BF');
  g.ellipse(0, 30, r, 40);
  g.fill();
  g.fillColor = hex('#C9CED9');
  g.ellipse(0, 36, r * 0.8, 26);
  g.fill();
}

/** Five daily-win reward cards on a progress rail; the last pays double. Returns the per-card tick overlays. */
function streakStrip(parent: Node): Node[] {
  const checks: Node[] = [];
  const rail = makeGraphics('Rail', parent);
  block(rail, 330, 26, { top: hex('#4A4F5C'), mid: hex('#3A3E49'), low: hex('#24262D') }, 8, 3);
  rail.node.setPosition(0, -34);
  for (let i = 0; i < 5; i++) {
    const c = makeNode('Card', parent, 52, 68);
    c.setPosition(-132 + i * 66, 6);
    c.angle = (i - 2) * -1.5;
    const g = makeGraphics('Bg', c);
    block(g, 46, 62, { top: hex('#7FE04A'), mid: hex('#4DBA2A'), low: hex('#2D7F15') }, 6, 3);
    const q = caption(c, i === 4 ? '2x' : '?', 32, 50, Kit.amber);
    q.node.setPosition(0, 2);
    // Won today: the card turns over to a tick.
    const chk = makeNode('Won', c);
    const cg = makeGraphics('Tick', chk);
    block(cg, 46, 62, { top: hex('#FFE07A'), mid: hex('#FFC21A'), low: hex('#C07A00') }, 6, 3);
    for (const [lw, col] of [
      [12, Kit.outline],
      [6, hex('#FFFFFF')],
    ] as const) {
      cg.lineWidth = lw;
      cg.strokeColor = col;
      cg.moveTo(-12, 2);
      cg.lineTo(-3, -8);
      cg.lineTo(13, 12);
      cg.stroke();
    }
    setShown(chk, false);
    checks.push(chk);
  }
  return checks;
}
