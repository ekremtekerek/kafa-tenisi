import {
  Component,
  UIOpacity,
  EventKeyboard,
  EventTouch,
  Game,
  Graphics,
  Input,
  KeyCode,
  Label,
  Node,
  ResolutionPolicy,
  Vec2,
  Vec3,
  _decorator,
  game,
  input,
  profiler,
  sys,
  tween,
  view,
} from 'cc';
import { currentIsRtl, initI18n, t } from '../i18n/i18n';
import { serverUrl } from '../net/config';
import { OnlineMatch, type OnlineStatus } from '../net/online';
import type { PlayerCard } from '../net/protocol';
import { Bot, BotLevels } from '../sim/bot';
import { CAPTURE, CAPTURE_LOCALE } from './capture';
import { FP, READY_TICKS, TICK_RATE } from '../sim/constants';
import { In } from '../sim/input';
import { resetMatch, step } from '../sim/match';
import { BASE_STATS, ROSTER, statsFor, withBonus } from '../sim/roster';
import {
  Ev,
  Phase,
  Reason,
  S_EVENTS,
  S_LAST_TOUCHER,
  P_X,
  S_GOLDEN,
  S_PHASE,
  S_PHASE_TIMER,
  S_POINT_WINNER,
  S_POWER_EV,
  P_METER,
  P_USES,
  P_USES2,
  playerBase,
  S_POINT_REASON,
  S_SCORE_A,
  S_SCORE_B,
  S_TIME_LEFT,
  S_WINNER,
  createState,
} from '../sim/state';
import { loadAccessoryArt, loadCharacterArt } from './character';
import { accDef } from '../meta/accessories';
import { loadCrowd } from './crowd';
import { isShown, loadBackdrops, loadGameFont, loadUiFrames, makeNode, setShown } from './draw';
import { MatchView, makeBackground, paintBackground } from './MatchView';
import { type Profile, type ResultMode, adFree, ensureWelcome, accStats, matchCards, wear, applyReward, charLevel, clubActive, daily, finishArena, grantProduct, startArena, grantExtra, grantPrize, loadProfile, matchLoadout, recordMatch, rewardFor, spendPowers, identity, country, addInbox, saveProfile, adoptCloud, cloudData, markCloud, statValue } from './profile';
import { detectCountry, loadFlags } from './flags';
import { LeaderboardPopup } from './ui/LeaderboardPopup';
import { ModerationPopup } from './ui/ModerationPopup';
import { isBlocked, shownName } from './blocklist';
import { RankingClient } from '../net/ranking';
import type { BoardPeriod } from '../net/protocol';
import { METER_MAX, POWER_IDS } from '../sim/powers';
import { TouchControls } from './TouchControls';
import { type Difficulty, HomeScreen } from './ui/HomeScreen';
import { CharactersScreen } from './ui/CharactersScreen';
import { PackOpenScreen, ShopScreen } from './ui/ShopScreen';
import { CalendarPopup, CoachPopup, Popup, type PopupHost, QuestsPopup, WatchPopup, prizeLook } from './ui/DailyPopups';
import { AchievementsPopup, CareerPopup, LeaguePopup, SeasonPopup } from './ui/ProgressPopups';
import { PowersPopup } from './ui/PowersPopup';
import { SettingsPopup } from './ui/SettingsPopup';
import { ArenaPopup, CollectionPopup, EventPopup, MiniGamesPopup, NewsPopup } from './ui/ContentPopups';
import { ARENA_RULES, ARENA_TIERS } from '../meta/content';
import { PauseScreen } from './ui/PauseScreen';
import { ResultScreen } from './ui/ResultScreen';
import { Scoreboard } from './ui/Scoreboard';
import { type Frame, type Screen } from './ui/screen';
import { SearchScreen } from './ui/SearchScreen';
import { Kit, caption, roundButton } from './ui/kit';
import { EmotePanel } from './ui/EmotePanel';
import { AccountPopup } from './ui/AccountPopup';
import { NamePopup } from './ui/NamePopup';
import { botAnswers, botReactsToPoint, emoteText, isEmoji } from './emotes';
import { fakeCard, rng } from '../net/fakes';
import { Tutorial } from './Tutorial';
import { levelFor } from '../net/ghost';
import { Ads } from './ads';
import { Store } from '../platform/store';
import { type GamesState, PlayGamesBridge, inviteLink, maybeAskReview, onRoomLink, shareText } from '../platform/games';
import { callBool } from '../platform/native';
import { otaRevision, otaStarted, runOta } from '../platform/ota';
import { ClubPopup, NoAdsPopup } from './ui/OfferPopups';
import { AdBreakPopup } from './ui/AdBreakPopup';
import { TeamPopup } from './ui/TeamPopup';
import { ACHIEVEMENTS, stadiumFor } from '../meta/progress';
import { RoomPopup } from './ui/RoomPopup';
import type { Entry } from '../net/online';
import type { MatchMode, RoomKind } from '../net/protocol';
import { InboxPopup } from './ui/InboxPopup';
import { LoadingScreen, loadKeyArt } from './ui/LoadingScreen';
import { INTERSTITIAL_EVERY, INTERSTITIAL_FREE_MATCHES } from '../platform/adsConfig';
import { Audio, setSound } from './audio';
import { ButtonGroup } from './ui/widgets';
import { Confetti } from './fx';
import { text } from './ui/widgets';

const { ccclass } = _decorator;

const DESIGN_W = 1280;
const DESIGN_H = 720;
const STEP = 1 / TICK_RATE;
/** Never simulate more than this many ticks per rendered frame (spiral-of-death guard). */
const MAX_STEPS_PER_FRAME = 5;
/** VS card stays up this long before the online match starts (both peers wait the same). */
const VS_INTRO_S = 1.6;
type PopName = 'calendar' | 'quests' | 'watch' | 'coach' | 'league' | 'achievements' | 'season' | 'career' | 'powers' | 'settings' | 'minigames' | 'event' | 'arena' | 'collection' | 'news' | 'noAds' | 'club' | 'inbox' | 'team' | 'room' | 'ranking' | 'account' | 'adBreak' | 'name' | 'moderate';
const NO_GEAR = { glasses: 0, trail: 0, shoefx: 0, celebrate: 0, kit: 0 };
function capital(s: string): string {
  return s.charAt(0).toLocaleUpperCase() + s.slice(1);
}

/** Store version, plus the over-the-air update running on top of it ("1.1.3 · u2"). */
function versionLabel(): string {
  const r = otaRevision();
  return r ? `${APP_VERSION} · u${r}` : APP_VERSION;
}

/** Reward of the between-matches rewarded interstitial (an online win pays 60). */
const AD_BREAK_COINS = 40;

/** Shown in Settings; bump with each store release. */
const APP_VERSION = '1.1.3';

type Mode = 'bot' | 'local' | 'online';

/**
 * Orchestrates screens and the match loop. Simulation is fixed-step 60 Hz;
 * rendering interpolates between the last two states at the display rate.
 */
@ccclass('GameRoot')
export class GameRoot extends Component {
  private readonly state = createState();
  private readonly prev = createState();
  /** The state being played/rendered: `state` offline, the rollback state online. */
  private cur: Int32Array = this.state;
  private acc = 0;
  private running = false;
  private paused = false;
  private mode: Mode = 'bot';
  private difficulty: Difficulty = 'normal';
  /** Name shown for an arena opponent. */
  private oppName = '';
  /** First-run training match (null otherwise). */
  private tutorial: Tutorial | null = null;
  private tutStartX = 0;
  private tutLastBtn = 0;
  private tutBtnAt = 0;
  /** Seconds the simulation holds after a strike (hit feel). */
  private hitStop = 0;
  /** Training: a steadier coach who sends the ball back while you practise shots. */
  private coachBot: Bot | null = null;
  /** Restarts the training match for real once the controls are learnt. */
  private tutRestart: (() => void) | null = null;
  private bot: Bot | null = null;
  /** 2v2 offline: bots for players 2 (your mate) and 3; `bot` plays player 1. */
  private mates: Bot[] = [];
  /** The current match is 2v2. */
  private doubles = false;
  /** Rankings connection while the rankings window is open. */
  private rankClient: RankingClient | null = null;
  private prizesChecked = false;
  /** Offline 2v2 side names for the scoreboard and result. */
  private offlineSides: [string, string] = ['', ''];
  private online: OnlineMatch | null = null;
  private vsTimer = 0;
  private keys = [0, 0];
  /** Keys pressed since the last tick (a tap shorter than a tick still counts once). */
  private readonly keyTaps = [0, 0];
  /** The taps the current tick uses, and all taps of this frame (for the coach). */
  private readonly tapsLive = [0, 0];
  private frameTaps = 0;
  private ready = false;
  private profile!: Profile;

  // Scene.
  private sky!: Graphics;
  private matchView!: MatchView;
  private touch!: TouchControls;
  private hud!: Node;
  private board!: Scoreboard;
  private message!: Label;
  private confetti!: Confetti;
  private pauseBtn!: Node;
  /** Quick chat (bot and online matches). */
  private chatBtn!: Node;
  private emotes!: EmotePanel;
  private chatCooldown = 0;
  /** Bumps every match so late bot replies never land in the next one. */
  private chatEpoch = 0;
  private home!: HomeScreen;
  private chars: CharactersScreen | null = null;
  private shop: ShopScreen | null = null;
  private packOpen!: PackOpenScreen;
  /** Popups are built on open and destroyed on close (hidden UI still costs every frame). */
  private popMakers!: Record<PopName, () => Popup>;
  private readonly livePops = new Map<PopName, Popup>();
  private loading: LoadingScreen | null = null;

  private openPop(name: PopName): void {
    let p = this.livePops.get(name);
    if (!p) {
      p = this.popMakers[name]();
      this.livePops.set(name, p);
      p.layout(this.frame());
      this.refreshScreens();
    }
    p.open();
  }

  private refreshPops(): void {
    this.livePops.forEach((p) => p.visible && p.refresh());
  }

  /** Destroys every closed popup and the lobby-only screens that are not shown. */
  private dropHidden(): void {
    const dead: PopName[] = [];
    this.livePops.forEach((p, name) => {
      if (!p.visible) {
        p.root.destroy();
        dead.push(name);
      }
    });
    for (const n of dead) this.livePops.delete(n);
    if (this.chars && !this.chars.visible) {
      this.chars.root.destroy();
      this.chars = null;
    }
    if (this.shop && !this.shop.visible && !this.packOpen.visible) {
      this.shop.root.destroy();
      this.shop = null;
    }
    this.refreshScreens();
  }

  private charsScreen(): CharactersScreen {
    if (!this.chars) {
      this.chars = new CharactersScreen(this.node, () => this.goHome());
      this.chars.layout(this.frame());
      this.refreshScreens();
    }
    return this.chars;
  }

  private shopScreen(): ShopScreen {
    if (!this.shop) {
      this.shop = new ShopScreen(this.node, () => this.goHome(), (r, fresh, id) => this.packOpen.open(this.profile, r, fresh, id), {
        price: (id) => this.store.price(id),
        buy: (id) => this.store.buy(id),
      });
      this.shop.layout(this.frame());
      this.refreshScreens();
    }
    return this.shop;
  }

  /** Topmost first for touch routing; only screens that exist. */
  private refreshScreens(): void {
    const list: Screen[] = [this.packOpen, this.emotes];
    this.livePops.forEach((p) => list.push(p));
    list.push(this.pause, this.result, this.search);
    if (this.shop) list.push(this.shop);
    if (this.chars) list.push(this.chars);
    list.push(this.home);
    this.screens = list;
    // Keep overlays above newly created screens.
    this.packOpen.root.setSiblingIndex(this.node.children.length - 1);
  }
  private ads!: Ads;
  private store!: Store;
  private games!: PlayGamesBridge;
  private audio!: Audio;
  /** Extra reward waiting for the ad on the result screen. */
  private lastReward: { coins: number; trophies: number } = { coins: 0, trophies: 0 };
  /** Powers equipped for the current match (charged at the end). */
  private myLoad: [number, number] = [0, 0];
  /** Arena tier of the current match, -1 for a normal match. */
  private arenaTier = -1;
  private search!: SearchScreen;
  private result!: ResultScreen;
  private pause!: PauseScreen;
  private screens: Screen[] = [];

  // Render-side caches so labels only update when values change.
  private shownScoreA = -1;
  private shownScoreB = -1;
  private shownSeconds = -1;
  private shownPhase = -1;
  private shakeTime = 0;
  private shakePower = 0;
  private visW = 0;
  private visH = 0;
  private readonly touchPos = new Vec2();
  private readonly origin = new Vec3();
  private statsOn = false;

  async onLoad(): Promise<void> {
    view.setDesignResolutionSize(DESIGN_W, DESIGN_H, ResolutionPolicy.FIXED_HEIGHT);
    // Sim runs at a fixed 60 Hz; rendering interpolates, so 90/120 Hz screens get
    // smoother motion for free. 60 Hz screens are capped by the display/Swappy.
    game.frameRate = 120;
    profiler.hideStats(); // F3 toggles it

    const locale = await initI18n(CAPTURE_LOCALE || undefined);
    // Loading screen first (key art + font), then everything else with a real progress bar.
    const [art] = await Promise.all([loadKeyArt(), loadGameFont(locale)]);
    const loading = new LoadingScreen(this.node, art, versionLabel());
    this.loading = loading;
    // Over-the-air update first: when one was installed, start again on the new code.
    if (await runOta((p) => loading.showUpdate(p))) {
      game.restart();
      return;
    }
    const steps = [loadUiFrames(), loadCharacterArt(), loadAccessoryArt(), loadBackdrops(), loadCrowd(), loadFlags()];
    let done = 0;
    await Promise.all(steps.map((p) => p.then(() => loading.setProgress(++done / (steps.length + 1)))));
    this.profile = loadProfile((n) => t('profile.defaultName', { n }));
    ensureWelcome(this.profile);
    this.build();
    this.bindInput();
    game.on(Game.EVENT_HIDE, this.onAppHide, this);
    game.on(Game.EVENT_SHOW, this.onAppShow, this);
    // Android back (gesture or key): handled by the game, never quits it.
    (globalThis as { ktBack?: () => void }).ktBack = () => this.onBack();
    // First run: a guided training match before the lobby.
    if (this.profile.tutorialDone) this.goHome();
    else this.startTutorial();
    this.ready = true;
    // Opened from a friend's invite link (or one arrives later): straight into the room.
    onRoomLink((code) => this.joinFromLink(code));
    // The loading screen stays on top until the bar is full, then fades out.
    loading.root.setSiblingIndex(this.node.children.length - 1);
    loading.finish(() => (this.loading = null));
  }

  onDestroy(): void {
    input.off(Input.EventType.TOUCH_START, this.onTouchStart, this);
    input.off(Input.EventType.TOUCH_MOVE, this.onTouchMove, this);
    input.off(Input.EventType.TOUCH_END, this.onTouchEnd, this);
    input.off(Input.EventType.TOUCH_CANCEL, this.onTouchEnd, this);
    input.off(Input.EventType.KEY_DOWN, this.onKeyDown, this);
    input.off(Input.EventType.KEY_UP, this.onKeyUp, this);
    game.off(Game.EVENT_HIDE, this.onAppHide, this);
    game.off(Game.EVENT_SHOW, this.onAppShow, this);
    this.closeOnline();
  }

  // ---------------------------------------------------------------- build

  private build(): void {
    const root = this.node;
    this.sky = makeBackground(root);
    this.matchView = new MatchView(root);

    this.hud = makeNode('Hud', root);
    this.board = new Scoreboard(this.hud);
    this.message = caption(this.hud, '', 96, 1100, Kit.amber);
    this.pauseBtn = makeNode('Pause', this.hud, 84, 84);
    text('Glyph', this.pauseBtn, 'II', 42);
    this.chatBtn = roundButton(new ButtonGroup(), this.hud, 'chat', 80, () => {}).node;
    this.chatBtn.addComponent(UIOpacity);
    this.touch = new TouchControls(root);
    // Google Play Games on PC: keyboard and mouse, no thumb buttons.
    this.touch.keyboard = callBool('isPc');
    this.confetti = new Confetti(this.hud);

    this.home = new HomeScreen(root, {
      online: () => this.startOnline(),
      doubles: () => this.startOnline('2v2'),
      local: () => this.openPop('team'),
      characters: () => {
        this.home.hide();
        this.charsScreen().open(this.profile);
      },
      shop: () => {
        this.home.hide();
        this.shopScreen().open(this.profile);
      },
      calendar: () => this.openPop('calendar'),
      watch: () => this.openPop('watch'),
      quests: () => this.openPop('quests'),
      coach: () => this.openPop('coach'),
      league: () => this.openPop('league'),
      achievements: () => this.openPop('achievements'),
      season: () => this.openPop('season'),
      career: () => this.openPop('career'),
      powers: () => this.openPop('powers'),
      settings: () => this.openPop('settings'),
      minigames: () => this.openPop('minigames'),
      event: () => this.openPop('event'),
      arena: () => this.openPop('arena'),
      collection: () => this.openPop('collection'),
      news: () => this.openPop('news'),
      noAds: () => this.openPop('noAds'),
      club: () => this.openPop('club'),
      inbox: () => this.openPop('inbox'),
      ranking: () => this.openPop('ranking'),
      rename: () => this.openPop('name'),
    });
    const host: PopupHost = {
      profile: () => this.profile,
      watchAd: (pl) => (clubActive(this.profile) ? Promise.resolve(true) : this.ads.showRewarded(pl)),
      granted: (g) => {
        if (g.pack) this.packOpen.open(this.profile, g.pack, g.fresh, g.packId);
        this.home.setProfile(this.profile);
      },
      closed: () => {
        this.home.setProfile(this.profile);
        this.dropHidden();
      },
      price: (id) => this.store.price(id),
      buy: (id) => this.store.buy(id),
      restore: () => this.store.restore(),
    };
    // Store first: purchases restored at start-up are granted right away.
    this.store = new Store(
      (id) => {
        grantProduct(this.profile, id);
        this.audio?.play('reward');
        this.home.setProfile(this.profile);
        this.shop?.refresh();
        this.refreshPops();
      },
      () => {
        this.shop?.refresh();
        this.refreshPops();
      },
    );
    this.games = new PlayGamesBridge(() => this.gamesState());
    this.popMakers = {
      calendar: () => new CalendarPopup(root, host),
      quests: () => new QuestsPopup(root, host),
      watch: () => new WatchPopup(root, host),
      coach: () => new CoachPopup(root, host),
      league: () => new LeaguePopup(root, host),
      achievements: () => new AchievementsPopup(root, host, this.games.available ? () => this.games.showAchievements() : null),
      season: () => new SeasonPopup(root, host),
      career: () => new CareerPopup(root, host),
      powers: () => new PowersPopup(root, host),
      settings: () =>
        new SettingsPopup(
          root,
          host,
          APP_VERSION,
          () => this.startTutorial(),
          () => this.openPop('account'),
        ),
      adBreak: () => new AdBreakPopup(root, host),
      account: () => new AccountPopup(root, host, { code: () => this.accountCode(), redeem: (c) => this.redeemAccount(c), deleteAccount: () => this.deleteAccount() }),
      name: () => new NamePopup(root, host, { claim: (n) => this.claimName(n), done: (n) => this.nameChosen(n) }),
      minigames: () => new MiniGamesPopup(root, host),
      event: () => new EventPopup(root, host),
      arena: () => new ArenaPopup(root, host, (tier) => this.startArenaMatch(tier)),
      collection: () => new CollectionPopup(root, host),
      news: () => new NewsPopup(root, host),
      noAds: () => new NoAdsPopup(root, host),
      club: () => new ClubPopup(root, host),
      inbox: () => new InboxPopup(root, host),
      ranking: () =>
        new LeaderboardPopup(
          root,
          {
            ...host,
            closed: () => {
              this.rankClient?.close();
              this.rankClient = null;
              host.closed();
            },
          },
          {
            board: (period) => this.fetchBoard(period),
            playGames: this.games.available ? () => this.games.showLeaderboards() : undefined,
            moderate: (name) => this.moderate(name),
          },
        ),
      moderate: () => new ModerationPopup(root, host, (name) => void this.reportPlayer(name)),
      team: () =>
        new TeamPopup(root, host, {
          party: () => this.openRoom('party'),
          friendly: () => this.openRoom('friendly'),
          local: () => this.startOffline('local'),
        }),
      room: () =>
        new RoomPopup(root, host, {
          create: (kind) => this.roomConnect({ create: kind }),
          join: (_kind, code) => this.roomConnect({ join: code }),
          switchTeam: () => this.online?.switchTeam(),
          start: () => this.online?.startRoom(),
          invite: (code) => shareText(t('room.inviteText', { code, url: inviteLink(code) })),
          // Closing the room window leaves the room (not once the match runs).
          leave: () => {
            if (this.mode === 'online' && !this.running && this.vsTimer <= 0) this.closeOnline();
          },
        }),
    };
    this.packOpen = new PackOpenScreen(root, () => {
      this.packOpen.hide();
      this.shop?.refresh();
      this.home.setProfile(this.profile);
      this.refreshPops();
    });
    this.search = new SearchScreen(root, () => this.goHome());
    this.result = new ResultScreen(root, {
      home: () => this.goHome(),
      rematch: () => (this.mode === 'online' ? this.startOnline() : this.startOffline(this.mode)),
      play: () => this.startOnline(),
      watchAd: (kind) => this.watchAd(kind),
      moderate: (name) => this.moderate(name),
    });
    this.pause = new PauseScreen(root, () => this.setPaused(false), () => this.goHome(), () => this.leaveOnline());
    this.emotes = new EmotePanel(
      root,
      (e) => this.sendEmote(e),
      (muted) => {
        this.profile.chatMuted = muted;
        saveProfile(this.profile);
      },
    );
    this.refreshScreens();
    // Ads: AdMob on Android, the labelled test placeholder elsewhere (topmost overlay).
    this.ads = new Ads(root);
    this.audio = new Audio(root);
    setSound(this.audio);
    if (this.profile.sound) this.audio.settings = { ...this.profile.sound };
    ButtonGroup.onClick = () => this.audio.play('click', 0.55);
    void this.audio.load().then(() => this.audio.refreshLoops());
    this.relayout(true);
  }

  private frame(): Frame {
    const w = this.visW;
    const h = this.visH;
    // Safe area (notches) in canvas-centered coordinates.
    const sa = sys.getSafeAreaRect();
    const left = Math.max(-w / 2 + 16, sa.x - w / 2 + 16);
    const right = Math.min(w / 2 - 16, sa.x + sa.width - w / 2 - 16);
    const bottom = Math.max(-h / 2, sa.y - h / 2);
    const top = Math.min(h / 2, sa.y + sa.height - h / 2);
    return { w, h, left, right, top, bottom };
  }

  private relayout(force = false): void {
    const vs = view.getVisibleSize();
    if (!force && vs.width === this.visW && vs.height === this.visH) return;
    this.visW = vs.width;
    this.visH = vs.height;
    paintBackground(this.sky, vs.width, vs.height);
    this.matchView.layout(vs.width, vs.height);
    this.touch.layout(vs.width, vs.height, this.mode === 'local');
    const f = this.frame();
    for (const s of this.screens) s.layout(f);
    this.board.root.setPosition(0, f.top - 60);
    this.message.node.setPosition(0, 110);
    const pauseX = currentIsRtl() ? f.right - 44 : f.left + 44;
    this.pauseBtn.setPosition(pauseX, f.top - 56);
    this.placeChat();
  }

  /** Chat button: next to the pause button (online that button offers to leave). */
  private placeChat(): void {
    const f = this.frame();
    const rtl = currentIsRtl();
    const pauseX = rtl ? f.right - 44 : f.left + 44;
    const x = isShown(this.pauseBtn) ? pauseX + (rtl ? -100 : 100) : pauseX;
    this.chatBtn.setPosition(x, f.top - 56);
    setShown(this.chatBtn, this.running && this.mode !== 'local' && !this.tutorial);
  }

  private toggleEmotes(): void {
    if (this.emotes.visible) return this.emotes.hide();
    if (this.chatCooldown > 0) return;
    this.emotes.setMuted(!!this.profile.chatMuted);
    this.emotes.layout(this.frame());
    this.emotes.show();
  }

  /** Shows a bubble over `seat` (others' bubbles respect mute). */
  private bubble(seat: number, e: number, mine = false): void {
    if (e < 0 || (!mine && this.profile.chatMuted)) return;
    // Quick chat from a player you blocked stays hidden.
    if (!mine && isBlocked(this.online?.players[seat]?.name ?? this.online?.opponent.name ?? '')) return;
    this.matchView.showBubble(seat, emoteText(e), isEmoji(e));
  }

  private sendEmote(e: number): void {
    this.emotes.hide();
    if (!this.running || this.chatCooldown > 0) return;
    this.chatCooldown = 2.5;
    const om = this.mode === 'online' ? this.online : null;
    this.bubble(om ? om.seat : 0, e, true);
    if (om) om.sendEmote(e);
    else if (this.mode === 'bot') this.botSays(botAnswers(e), 0.9 + Math.random() * 0.6);
  }

  /** A bot's quick-chat reply after a human-like pause. */
  private botSays(e: number, delay: number): void {
    if (e < 0) return;
    const epoch = this.chatEpoch;
    this.scheduleOnce(() => {
      if (this.running && epoch === this.chatEpoch) this.bubble(1, e);
    }, delay);
  }

  // ---------------------------------------------------------------- flow

  private hideAll(): void {
    for (const s of this.screens) s.hide();
  }

  /** Report / block window for another player (leaderboard rows, result screen). */
  private moderate(name: string): void {
    let p = this.livePops.get('moderate') as ModerationPopup | undefined;
    if (!p) {
      p = this.popMakers.moderate() as ModerationPopup;
      this.livePops.set('moderate', p);
      p.layout(this.frame());
      this.refreshScreens();
    }
    p.setTarget(name);
    p.open();
  }

  /** Sends a nickname report, connecting to the ranking server for it when needed. */
  private async reportPlayer(name: string): Promise<void> {
    if (this.rankClient) {
      this.rankClient.report(name, 'name');
      return;
    }
    const rc = new RankingClient();
    try {
      await rc.connect(serverUrl(sys.isNative), identity(this.profile), this.myCard());
      rc.report(name, 'name');
    } catch {
      // offline: nothing to do (the player can report again later)
    }
    setTimeout(() => rc.close(), 3000);
  }

  /** Rankings: (re)connects when needed, then asks for a board. */
  private async fetchBoard(period: BoardPeriod) {
    if (!this.rankClient) {
      const rc = new RankingClient();
      this.rankClient = rc;
      try {
        this.syncTrophies(await rc.connect(serverUrl(sys.isNative), identity(this.profile), this.myCard()));
      } catch (e) {
        if (this.rankClient === rc) this.rankClient = null;
        throw e;
      }
    }
    return this.rankClient.board(period);
  }

  /** Online trophies are kept by the server (rated results only). */
  private syncTrophies(tr: number): void {
    if (tr < 0 || tr === this.profile.trophies) return;
    this.profile.trophies = tr;
    saveProfile(this.profile);
    if (this.home.visible) this.home.setProfile(this.profile);
  }

  /**
   * Month-end ranking prizes: once per app start, quietly. Each prize goes to
   * the inbox first (saved), then is marked collected on the server.
   */
  private async checkPrizes(): Promise<void> {
    if (this.prizesChecked) return;
    this.prizesChecked = true;
    const rc = new RankingClient();
    try {
      this.syncTrophies(await rc.connect(serverUrl(sys.isNative), identity(this.profile), this.myCard()));
      if (await this.cloudRestore(rc)) return;
      for (const pr of await rc.prizes()) {
        addInbox(this.profile, 'inbox.monthly', { gems: pr.gems, pack: pr.pack as 0 | 1 | 2 | 3 }, pr.rank);
        await rc.claim(pr.pid);
      }
      if (this.home.visible) this.home.setProfile(this.profile);
    } catch {
      // offline: try again next start
    } finally {
      rc.close();
      this.bootChecked = true;
    }
  }

  private goHome(): void {
    if (this.tutorial) this.endTutorial(false);
    otaStarted(); // the lobby works: keep an installed update
    // Packs, upgrades and level-ups happen in the lobby too: keep Play Games current.
    this.games?.sync();
    void this.checkPrizes();
    void this.cloudSync();
    this.closeOnline();
    this.running = false;
    this.paused = false;
    this.bot = null;
    this.mates = [];
    this.cur = this.state;
    this.hideAll();
    setShown(this.hud, false);
    this.touch.setVisible(false);
    this.matchView.setMarker(-1, '');
    setShown(this.chatBtn, false);
    // The home screen is opaque: the world is not rendered underneath (saves battery).
    setShown(this.matchView.root, false);
    this.home.setProfile(this.profile);
    this.home.show();
    this.dropHidden();
    this.audio.setLoop('lobby');
    // No nickname yet (first run after training, or players from before nicknames): ask once per start.
    if (!this.profile.named && !this.nameAsked) {
      this.nameAsked = true;
      this.openPop('name');
    }
  }

  private nameAsked = false;

  /** Claims a nickname on the server (rejects when offline). */
  private async claimName(name: string) {
    const rc = new RankingClient();
    try {
      await rc.connect(serverUrl(sys.isNative), identity(this.profile), this.myCard());
      return await rc.setName(name);
    } finally {
      rc.close();
    }
  }

  private nameChosen(name: string): void {
    this.profile.name = name;
    this.profile.named = true;
    saveProfile(this.profile);
    this.home.setProfile(this.profile);
  }

  private showWorld(): void {
    this.audio.setLoop('crowd');
    setShown(this.matchView.root, true);
    setShown(this.hud, true);
    this.touch.setVisible(true);
    this.touch.reset();
    this.shownScoreA = this.shownScoreB = this.shownSeconds = this.shownPhase = -1;
    this.acc = 0;
    this.keys[0] = this.keys[1] = 0;
    this.keyTaps[0] = this.keyTaps[1] = 0;
    this.tapsLive[0] = this.tapsLive[1] = 0;
  }

  /** The match view for 1v1 (2 players) or 2v2 (4 players, wider court); rebuilt when that changes. */
  private useView(count: 2 | 4): void {
    if (this.matchView.count === count) return;
    const old = this.matchView;
    const idx = old.root.getSiblingIndex();
    const parent = old.root.parent!;
    old.root.destroy();
    this.matchView = new MatchView(parent, count);
    this.matchView.root.setSiblingIndex(idx);
    this.matchView.layout(this.visW, this.visH);
  }

  /** The coach's training match: one control at a time, then a short match to 3. */
  private startTutorial(): void {
    this.arenaTier = -1;
    this.startOffline('bot', false, true);
    const tut = new Tutorial(this.hud, () => this.endTutorial(true), this.touch.keyboard);
    this.tutorial = tut;
    const f = this.frame();
    tut.layout(f.top, f.right);
    tut.show();
    this.tutStartX = this.state[playerBase(0) + P_X];
    this.coachBot = new Bot(1, levelFor(30), 0x2545f491);
    this.tutLastBtn = 0;
    setShown(this.chatBtn, false);
  }

  /** Training over (skipped, or its match ended): never shown again. */
  private endTutorial(goHome: boolean): void {
    this.profile.tutorialDone = true;
    saveProfile(this.profile);
    this.tutorial?.root.destroy();
    this.tutorial = null;
    this.tutRestart = null;
    if (goHome) this.goHome();
  }

  /** Training: checks whether the player has done what the coach asked. */
  private tutorialTick(events: number): void {
    const tut = this.tutorial;
    if (!tut) return;
    const inp = this.touch.input(0) | this.keys[0] | this.frameTaps;
    if (inp & (In.KICK | In.LOB)) {
      this.tutLastBtn = inp & In.KICK ? In.KICK : In.LOB;
      this.tutBtnAt = Date.now();
    }
    // A shot counts when the player pressed the button and then touched the ball (foot or head).
    const touched = (events & (Ev.KICK_HIT | Ev.HEAD | Ev.BODY)) !== 0 && this.cur[S_LAST_TOUCHER] === 0;
    const mine = touched && Date.now() - this.tutBtnAt < 900;
    // Practice does not count: the score stays 0-0 until the real match.
    if (tut.current !== 'play') {
      this.cur[S_SCORE_A] = 0;
      this.cur[S_SCORE_B] = 0;
      this.message.string = ''; // the coach does the talking
    }
    let done = false;
    switch (tut.current) {
      case 'move':
        done = Math.abs(this.cur[playerBase(0) + P_X] - this.tutStartX) > 160 * FP;
        break;
      case 'jump':
        done = (events & Ev.JUMP) !== 0;
        break;
      case 'kick':
        done = mine && this.tutLastBtn === In.KICK;
        break;
      case 'lob':
        done = mine && this.tutLastBtn === In.LOB;
        break;
    }
    if (!done) return;
    this.audio.play('reward', 0.7);
    tut.next();
    // Controls learnt: the real (short) match starts from 0-0.
    if (tut.current === 'play') this.scheduleOnce(() => this.tutRestart?.(), 0.9);
  }

  /** Capture builds only: a strong bot plays our seat. */
  private autoBot: Bot | null = null;
  private autoSeat = -1;

  /** This phone's input for the next tick (touch + keys, or the capture bot). */
  private myInput(): number {
    if (!CAPTURE) return this.touch.input(0) | this.keyInput(0);
    const seat = this.mode === 'online' && this.online ? this.online.seat : 0;
    if (!this.autoBot || this.autoSeat !== seat) {
      this.autoBot = new Bot(seat, BotLevels.hard, 0x51ed270b ^ seat);
      this.autoSeat = seat;
    }
    return this.autoBot.think(this.cur);
  }

  private startOffline(mode: 'bot' | 'local', doubles = false, tutorial = false): void {
    this.closeOnline();
    this.mode = mode;
    this.doubles = doubles && mode === 'bot';
    this.useView(this.doubles ? 4 : 2);
    this.hideAll();
    const seed = (Date.now() & 0x7fffffff) | 1;
    this.bot = mode === 'bot' ? new Bot(1, tutorial ? levelFor(0) : BotLevels[this.difficulty], seed) : null;
    // Mate and second opponent: same bot level as the first opponent.
    this.mates = this.doubles ? [new Bot(2, BotLevels[this.difficulty], seed ^ 0x5bd1e995), new Bot(3, BotLevels[this.difficulty], seed ^ 0x2545f491)] : [];
    this.cur = this.state;
    const p = this.profile;
    const myLvl = charLevel(p, p.look);
    // The bot plays another character at the player's level (difficulty is separate).
    const other = (p.look + 1) % ROSTER.length;
    // Accessory bonus is yours; the bot gets the same so the match stays fair.
    const bonus = accStats(p);
    const sa = mode === 'bot' ? withBonus(statsFor(p.look, myLvl), bonus) : BASE_STATS;
    const sb = mode === 'bot' ? withBonus(statsFor(other, myLvl), bonus) : BASE_STATS;
    // Powers: yours from the inventory, the bot gets two random ones.
    this.myLoad = mode === 'bot' && !tutorial ? matchLoadout(p) : [0, 0];
    const r = (Date.now() >>> 3) % POWER_IDS.length;
    const botLoad: [number, number] = mode === 'bot' && !tutorial ? [POWER_IDS[r], POWER_IDS[(r + 1 + ((Date.now() >>> 7) % (POWER_IDS.length - 1))) % POWER_IDS.length]] : [0, 0];
    // Training: practice first (no score limit), then a match to 3.
    const rules = tutorial ? { ticks: 600 * TICK_RATE, target: 99 } : this.arenaTier >= 0 ? { ticks: ARENA_RULES.seconds * TICK_RATE, target: ARENA_RULES.target } : undefined;
    // 2v2: your mate and the second opponent are two more characters at your level.
    const mateLook = (p.look + 2) % ROSTER.length;
    const opp2Look = (p.look + 3) % ROSTER.length;
    const sm = withBonus(statsFor(mateLook, myLvl), bonus);
    const so = withBonus(statsFor(opp2Look, myLvl), bonus);
    const pw2 = (k: number): [number, number] => [POWER_IDS[(r + k) % POWER_IDS.length], POWER_IDS[(r + k + 2) % POWER_IDS.length]];
    resetMatch(this.state, sa, sb, this.myLoad, botLoad, rules, this.doubles ? { stats: [sm, so], loads: [pw2(1), pw2(3)] } : undefined);
    this.tutRestart = tutorial
      ? () => {
          resetMatch(this.state, sa, sb, [0, 0], [0, 0], { ticks: 150 * TICK_RATE, target: 3 });
          this.prev.set(this.state);
        }
      : null;
    this.touch.setPowers(this.myLoad, this.visW, this.visH);
    // Looks: yours from what you wear, the bot picks some at random.
    const rnd = (n: number) => 1 + ((Date.now() >>> (n * 3)) % 3);
    this.matchView.setGear(0, mode === 'bot' ? this.myGear() : NO_GEAR);
    this.matchView.setGear(1, mode === 'bot' ? { glasses: (Date.now() >>> 9) % 2 ? rnd(1) : 0, trail: rnd(2), shoefx: rnd(3), celebrate: rnd(4), kit: (Date.now() >>> 11) % 3 ? rnd(5) : 0 } : NO_GEAR);
    this.prev.set(this.state);
    this.matchView.setStadium(stadiumFor(p.trophies, p.level));
    this.showWorld();
    this.touch.layout(this.visW, this.visH, mode === 'local');
    setShown(this.pauseBtn, true);
    this.chatEpoch++;
    this.chatCooldown = 0;
    this.matchView.setMarker(-1, '');
    this.matchView.setLooks(mode === 'bot' ? p.look : 0, mode === 'bot' ? other : 1, sa.size, sb.size);
    if (this.doubles) {
      this.matchView.setLook(2, mateLook, sm.size);
      this.matchView.setLook(3, opp2Look, so.size);
      this.matchView.setGear(2, { glasses: rnd(6) % 2 ? rnd(7) : 0, trail: rnd(8), shoefx: rnd(9), celebrate: rnd(10), kit: rnd(4) });
      this.matchView.setGear(3, { glasses: 0, trail: rnd(5), shoefx: rnd(6), celebrate: rnd(7), kit: rnd(8) });
      // In a crowd of four, mark yourself.
      this.matchView.setMarker(0, t('online.you'));
      this.offlineSides = [`${p.name} + ${capital(ROSTER[mateLook].id)}`, `${capital(ROSTER[other].id)} + ${capital(ROSTER[opp2Look].id)}`];
      this.board.setPlayers(this.offlineSides[0], p.look, this.offlineSides[1], other);
    } else if (mode === 'bot') {
      // Arena opponents look like players too; the training match is the coach.
      this.oppName = tutorial ? t('tut.coach') : fakeCard(this.myCard(), rng(seed)).name;
      this.board.setPlayers(p.name, p.look, this.oppName, other);
    }
    else this.board.setPlayers('1', 0, '2', 1);
    if (mode !== 'local') this.prepareAdBreak();
    this.running = true;
    this.paused = false;
    this.placeChat();
  }

  private myCard(): PlayerCard {
    const b = accStats(this.profile);
    const g = this.myGear();
    return {
      name: this.profile.name,
      trophies: this.profile.trophies,
      look: this.profile.look,
      lvl: charLevel(this.profile, this.profile.look),
      form: this.profile.form ?? '',
      pw: matchLoadout(this.profile),
      acc: [b.spd, b.jmp, b.pwr, b.size],
      gear: [g.glasses, g.trail, g.shoefx, g.celebrate],
      kit: g.kit,
      cc: country(this.profile, detectCountry),
    };
  }

  /** What I wear, as effect variants (0 = nothing). */
  private myGear(): { glasses: number; trail: number; shoefx: number; celebrate: number; kit: number } {
    const w = wear(this.profile);
    const n = (id?: string) => (id ? accDef(id)?.n ?? 0 : 0);
    return { glasses: n(w.glasses), trail: n(w.trail), shoefx: n(w.shoefx), celebrate: n(w.celebrate), kit: n(w.kit) };
  }

  /** Arena challenge: uses a ticket, then a short first-to-4 match vs the tier's bot. */
  private startArenaMatch(tier: number): void {
    if (!startArena(this.profile)) return;
    this.arenaTier = tier;
    this.difficulty = ARENA_TIERS[tier].bot;
    this.startOffline('bot');
  }

  private startOnline(mode: MatchMode = '1v1'): void {
    this.closeOnline();
    this.mode = 'online';
    this.running = false;
    this.hideAll();
    setShown(this.hud, false);
    this.touch.setVisible(false);
    setShown(this.matchView.root, false);
    this.search.begin(this.myCard());
    this.connectOnline({ queue: mode });
  }

  private connectOnline(entry: Entry): OnlineMatch {
    const om = new OnlineMatch({
      onStatus: (st) => this.onOnlineStatus(om, st),
      onMatchStart: (seat, opp) => this.onOnlineFound(om, seat, opp),
      onRoom: (room) => {
        if (om === this.online) this.roomPopup().setRoom(room);
      },
      onRoomError: (code) => {
        if (om === this.online) this.roomPopup().showError(code);
      },
      onTrophies: (tr) => this.syncTrophies(tr),
      onEmote: (seat, e) => {
        if (om === this.online && this.running) this.bubble(seat, e);
      },
    });
    this.online = om;
    void om.connect(serverUrl(sys.isNative), this.myCard(), entry, identity(this.profile));
    return om;
  }

  /** 2v2 with a friend ('party') or four friends ('friendly'): the room window. */
  private openRoom(kind: RoomKind): void {
    this.roomPopup().openFor(kind);
  }

  /** An invite link was opened: join that room (not in the middle of a match). */
  private joinFromLink(code: string): void {
    if (!this.ready || this.running || this.tutorial || this.vsTimer > 0) return;
    if (this.mode === 'online' && this.online) return;
    this.roomPopup().openFor('party');
    this.roomConnect({ join: code });
  }

  /** Earned achievement steps and best scores, for Play Games. */
  private gamesState(): GamesState {
    const p = this.profile;
    const earned: string[] = [];
    for (const a of ACHIEVEMENTS) {
      const v = statValue(p, a.id);
      a.steps.forEach((goal, k) => {
        if (v >= goal) earned.push(`${a.id}:${k}`);
      });
    }
    return { earned, scores: { trophies: p.trophies, wins: p.wins } };
  }

  private roomPopup(): RoomPopup {
    let p = this.livePops.get('room') as RoomPopup | undefined;
    if (!p) {
      p = this.popMakers.room() as RoomPopup;
      this.livePops.set('room', p);
      p.layout(this.frame());
      this.refreshScreens();
    }
    return p;
  }

  /** Creates or joins a private room (the window stays open and shows it). */
  private roomConnect(entry: Entry): void {
    this.closeOnline();
    this.mode = 'online';
    this.running = false;
    this.roomPopup().setStatus(t('online.connecting'));
    this.connectOnline(entry);
  }

  /** My team: 0 = left, 1 = right (online it follows the seat; 2v2 seats 0/2 left, 1/3 right). */
  private myTeam(): number {
    return this.mode === 'online' && this.online ? this.online.seat & 1 : 0;
  }

  /** "Ayşe + Kofi" for a 2v2 side, the player's name in 1v1. */
  private sideName(team: number): string {
    const om = this.online;
    if (!om) return this.offlineSides[team];
    if (om.players.length < 4) return shownName(om.players[team]?.name ?? '');
    return `${shownName(om.players[team].name)} + ${shownName(om.players[team + 2].name)}`;
  }

  /** The opponent's character as they chose it (mirror matches are allowed; the marker tells you apart). */
  private oppLook(opp: PlayerCard): number {
    return opp.look % ROSTER.length;
  }

  private onOnlineFound(om: OnlineMatch, seat: number, oppIn: PlayerCard): void {
    if (om !== this.online) return;
    // A blocked player's name never shows (App Store rule 1.2).
    const opp = { ...oppIn, name: shownName(oppIn.name), look: this.oppLook(oppIn) };
    // Room matches arrive with the room window open: switch to the VS screen.
    const room = this.livePops.get('room');
    if (room?.visible) room.hide();
    if (!this.search.visible) this.search.begin(this.myCard());
    this.search.found(opp);
    this.vsTimer = VS_INTRO_S;
    // Online you play in the grander stadium of the two sides.
    const myTier = stadiumFor(this.profile.trophies, this.profile.level);
    const me = this.myCard();
    if (om.mode === '2v2' && om.players.length === 4) {
      this.useView(4);
      om.players.forEach((c, p) => {
        const card = p === seat ? me : c;
        const look = this.oppLook(card);
        this.matchView.setLook(p, look, statsFor(look, card.lvl).size);
        const g = card.gear ?? [0, 0, 0, 0];
        this.matchView.setGear(p, p === seat ? this.myGear() : { glasses: g[0], trail: g[1], shoefx: g[2], celebrate: g[3], kit: card.kit ?? 0 });
      });
      this.board.setPlayers(this.sideName(0), this.oppLook(om.players[0]), this.sideName(1), this.oppLook(om.players[1]));
      this.matchView.setStadium(Math.max(myTier, ...om.players.map((c) => stadiumFor(c.trophies, 1))));
      return;
    }
    this.useView(2);
    this.matchView.setStadium(Math.max(myTier, stadiumFor(opp.trophies, 1)));
    if (seat === 0) this.board.setPlayers(me.name, me.look, opp.name, opp.look);
    else this.board.setPlayers(opp.name, opp.look, me.name, me.look);
    const sMe = statsFor(me.look, me.lvl).size;
    const sOpp = statsFor(opp.look, opp.lvl).size;
    this.matchView.setLooks(seat === 0 ? me.look : opp.look, seat === 0 ? opp.look : me.look, seat === 0 ? sMe : sOpp, seat === 0 ? sOpp : sMe);
    const og = opp.gear ?? [0, 0, 0, 0];
    this.matchView.setGear(seat, this.myGear());
    this.matchView.setGear(1 - seat, { glasses: og[0], trail: og[1], shoefx: og[2], celebrate: og[3], kit: opp.kit ?? 0 });
  }

  /** Called when the VS intro ends: switch to the live rollback state. */
  private beginOnlinePlay(): void {
    this.myLoad = matchLoadout(this.profile);
    this.touch.setPowers(this.myLoad, this.visW, this.visH);
    const om = this.online;
    if (!om) return;
    this.search.hide();
    this.cur = om.state;
    this.prev.set(this.cur);
    this.showWorld();
    this.touch.layout(this.visW, this.visH, false);
    // Online the button does not pause (that would freeze the opponent): it offers to leave.
    setShown(this.pauseBtn, true);
    this.matchView.setMarker(om.seat, t('online.you'));
    this.chatEpoch++;
    this.chatCooldown = 0;
    this.prepareAdBreak();
    this.running = true;
    this.paused = false;
    this.placeChat();
  }

  private onOnlineStatus(om: OnlineMatch, st: OnlineStatus): void {
    if (om !== this.online) return;
    switch (st) {
      case 'connecting':
        this.search.setStatus(t('online.connecting'));
        break;
      case 'room':
        break;
      case 'opponentLeft':
        if (!this.result.visible) this.finish(true, t('online.youWinForfeit'));
        break;
      case 'queued':
        this.search.setStatus(t('online.searching'));
        // A party waiting for opponents: the room window says so.
        if (this.livePops.get('room')?.visible) this.roomPopup().setStatus(t('online.searching'));
        break;
      case 'playerLeft': {
        if (this.result.visible) break;
        // An opponent left: you win. Your mate left: the match is called off, nobody loses trophies.
        if ((om.leftSeat & 1) !== (om.seat & 1)) {
          this.finish(true, t('online.youWinForfeit'));
          break;
        }
        this.running = false;
        setShown(this.hud, false);
        this.touch.setVisible(false);
        setShown(this.matchView.root, false);
        this.vsTimer = 0;
        if (!this.search.visible) this.search.begin(this.myCard());
        this.search.setStatus(t('team.mateLeft'));
        break;
      }
      case 'desync':
      case 'disconnected':
      case 'failed': {
        if (this.result.visible) break;
        const msg = t(st === 'desync' ? 'online.desync' : st === 'failed' ? 'online.failed' : 'online.disconnected');
        const room = this.livePops.get('room');
        if (room?.visible && !this.running) {
          this.roomPopup().setStatus(msg);
          break;
        }
        this.running = false;
        setShown(this.hud, false);
        this.touch.setVisible(false);
        setShown(this.matchView.root, false);
        this.vsTimer = 0;
        if (!this.search.visible) this.search.begin(this.myCard());
        this.search.setStatus(msg);
        break;
      }
    }
  }

  private closeOnline(): void {
    if (this.online) {
      this.online.close();
      this.online = null;
    }
    this.vsTimer = 0;
  }

  private setPaused(v: boolean): void {
    if (!this.running) return;
    if (this.mode === 'online') {
      // Nothing pauses online; the panel only asks "leave the match?" while it plays on.
      if (v && !this.result.visible) {
        this.emotes.hide();
        this.pause.showFor(true);
      } else this.pause.hide();
      this.touch.reset();
      return;
    }
    this.paused = v;
    if (v) this.pause.showFor(false);
    else this.pause.hide();
    this.touch.reset();
    this.acc = 0;
  }

  private lastBack = 0;

  /** Back: close the top window, leave a screen, pause an offline match; online it asks to leave. */
  private onBack(): void {
    const now = Date.now();
    if (now - this.lastBack < 250) return; // key and gesture can both arrive
    this.lastBack = now;
    if (!this.ready || this.tutorial) return;
    for (const s of this.screens) {
      if (!s.visible) continue;
      if (s === this.emotes) this.emotes.hide();
      else if (s instanceof Popup) s.dismiss();
      else if (s === this.pause) this.setPaused(false);
      else if (s === this.search) {
        if (this.vsTimer <= 0) this.goHome();
      } else if (s === this.result) this.goHome();
      else if (s === this.home) return;
      else if (s === this.packOpen) return;
      else this.goHome(); // shop, characters
      return;
    }
    if (this.running) this.setPaused(true);
  }

  /** Back from a call or another app: touches that began before are gone (the first tap used to be lost). */
  private onAppShow(): void {
    for (const sc of this.screens) sc.group.cancel();
    this.tutorial?.group.cancel();
    this.touch.reset();
  }

  private onAppHide(): void {
    // Online keeps playing (a background trip must not open the leave question).
    if (this.running && this.mode !== 'online' && !this.result.visible) this.setPaused(true);
    // Leaving the app: back up what changed.
    void this.cloudSync();
  }

  // ---------------------------------------------------------------- cloud save

  private cloudBusy = false;
  private bootChecked = false;

  /** Backs the profile up to the server when it changed since the last backup. */
  private async cloudSync(): Promise<void> {
    const p = this.profile;
    // Not before the start-up check: a newer copy on the server must win over this phone first.
    if (!p || !this.bootChecked || this.cloudBusy || (p.rev ?? 0) === p.cloudRev) return;
    this.cloudBusy = true;
    const rc = new RankingClient();
    try {
      await rc.connect(serverUrl(sys.isNative), identity(p), this.myCard());
      const rev = p.rev ?? 0;
      const r = await rc.save(rev, cloudData(p));
      if (r.ok) markCloud(p, rev);
      // The server holds a higher revision (an older copy of this phone was restored):
      // this phone is the one in use, so it moves ahead and wins next time.
      else if (r.rev >= rev) p.rev = r.rev + 1;
    } catch {
      // offline: next time
    } finally {
      rc.close();
      this.cloudBusy = false;
    }
  }

  /** On start: a newer copy on the server (restored backup of this phone) replaces the local one. */
  private async cloudRestore(rc: RankingClient): Promise<boolean> {
    const p = this.profile;
    const d = await rc.load();
    if (!d.data || d.rev <= (p.rev ?? 0)) return false;
    if (!adoptCloud(d.data, d.rev, identity(p))) return false;
    game.restart();
    return true;
  }

  private async accountCode(): Promise<string> {
    const rc = new RankingClient();
    try {
      await rc.connect(serverUrl(sys.isNative), identity(this.profile), this.myCard());
      // Back up first, so the code always brings the latest progress.
      const rev = this.profile.rev ?? 0;
      const r = await rc.save(rev, cloudData(this.profile));
      if (r.ok) markCloud(this.profile, rev);
      return await rc.transferCode();
    } finally {
      rc.close();
    }
  }

  /** Deletes the account on the server and on this phone, then starts fresh. */
  private async deleteAccount(): Promise<boolean> {
    const rc = new RankingClient();
    try {
      await rc.connect(serverUrl(sys.isNative), identity(this.profile), this.myCard());
      if (!(await rc.deleteAccount())) return false;
    } finally {
      rc.close();
    }
    sys.localStorage.clear();
    game.restart();
    return true;
  }

  /** Moves an account to this phone with its transfer code, then restarts with it. */
  private async redeemAccount(code: string): Promise<'ok' | 'bad' | 'tries' | 'offline'> {
    const url = serverUrl(sys.isNative);
    let r: Awaited<ReturnType<typeof RankingClient.redeem>>;
    try {
      r = await RankingClient.redeem(url, code);
    } catch {
      return 'offline';
    }
    if (r === 'bad' || r === 'tries') return r;
    const rc = new RankingClient();
    try {
      await rc.connect(url, r, this.myCard());
      const d = await rc.load();
      if (d.data && adoptCloud(d.data, d.rev, r)) {
        game.restart();
        return 'ok';
      }
      // No backup yet on that account: keep this phone's progress under it.
      this.profile.net = r;
      saveProfile(this.profile);
      game.restart();
      return 'ok';
    } catch {
      return 'offline';
    } finally {
      rc.close();
    }
  }

  // ---------------------------------------------------------------- loop

  update(dt: number): void {
    this.loading?.update(dt);
    if (!this.ready) return;
    this.relayout();
    this.ads.update(dt);
    if (this.ads.active) return;

    if (this.home.visible) {
      this.home.update(dt);
      this.livePops.forEach((pop) => pop.visible && pop.update(dt));
      return; // nothing else runs under the lobby
    }
    if (this.chars?.visible) {
      this.chars.update(dt);
      return;
    }
    if (this.shop?.visible || this.packOpen.visible) {
      this.shop?.update(dt);
      return;
    }
    if (this.search.visible) {
      this.search.update(dt);
      if (this.vsTimer > 0) {
        this.vsTimer -= dt;
        if (this.vsTimer <= 0) this.beginOnlinePlay();
      }
    }
    if (this.result.visible) this.result.update(dt);
    if (this.chatCooldown > 0) {
      this.chatCooldown = Math.max(0, this.chatCooldown - dt);
      this.chatBtn.getComponent(UIOpacity)!.opacity = this.chatCooldown > 0 ? 110 : 255;
    }

    if (this.running && !this.paused) {
      // Hit-stop: the world holds still for a few frames after a strike.
      if (this.hitStop > 0) this.hitStop = Math.max(0, this.hitStop - dt);
      else this.acc += Math.min(dt, 0.25);
      let steps = 0;
      let events = 0;
      this.frameTaps = 0;
      const om = this.mode === 'online' ? this.online : null;
      while (this.acc >= STEP && steps < MAX_STEPS_PER_FRAME) {
        this.prev.set(this.cur);
        // Key presses shorter than a tick still count once (see keyInput).
        this.frameTaps |= this.keyTaps[0];
        this.tapsLive[0] = this.keyTaps[0];
        this.tapsLive[1] = this.keyTaps[1];
        this.keyTaps[0] = 0;
        this.keyTaps[1] = 0;
        if (om) {
          if (!om.advance(this.myInput())) {
            // Waiting for the peer: hold the frame instead of predicting further.
            this.acc = 0;
            break;
          }
        } else {
          const ia = this.myInput();
          // Training: the coach waits while you learn to move and jump, then feeds you balls to hit.
          const tc = this.tutorial?.current;
          const ib = this.bot
            ? tc === 'move' || tc === 'jump'
              ? 0
              : tc === 'kick' || tc === 'lob'
                ? this.coachBot!.think(this.state)
                : this.bot.think(this.state)
            : this.touch.input(1) | this.keyInput(1);
          if (this.mates.length) step(this.state, ia, ib, this.mates[0].think(this.state), this.mates[1].think(this.state));
          else step(this.state, ia, ib);
        }
        events |= this.cur[S_EVENTS];
        this.acc -= STEP;
        steps++;
      }
      if (steps === MAX_STEPS_PER_FRAME) this.acc = 0;
      this.tutorialTick(events);
      this.onEvents(events);
    }

    if (isShown(this.matchView.root)) {
      this.updateShake(dt);
      this.matchView.render(this.prev, this.cur, this.acc / STEP, dt);
    }
    this.tutorial?.update(dt, (bit) => this.touch.buttonBox(bit));
    if (isShown(this.hud)) {
      this.updateHud();
      this.confetti.update(dt);
    }
  }

  private onEvents(ev: number): void {
    const a = this.audio;
    if (ev & Ev.SMASH) {
      a.play('smash');
      a.vibrate(0.04);
    } else if (ev & Ev.KICK_HIT) a.play('hit');
    if (ev & Ev.KICK_HIT) {
      // Hit feel: flash + sparks, a tiny freeze (offline and filler matches), a tap of vibration.
      const kind = ev & Ev.SMASH ? 'smash' : ev & Ev.HEAD_SHOT ? 'head' : 'kick';
      this.matchView.impact(this.cur, kind);
      if (this.mode !== 'online' || this.online?.ghost) this.hitStop = kind === 'smash' ? 0.085 : 0.045;
      if (kind !== 'smash') a.vibrate(0.015);
    }
    if (ev & Ev.HEAD_SHOT) {
      this.matchView.headShot(this.cur);
      a.play('head', 1);
    } else if (ev & Ev.HEAD) a.play('head', 0.8);
    if (ev & Ev.GROUND) a.play('bounce', 0.5);
    if (ev & Ev.NET) a.play('net');
    if (ev & Ev.JUMP) a.play('jump', 0.35);
    if (ev & Ev.FIRE_HIT) a.play('fire');
    if (ev & Ev.POWER) {
      const id = this.cur[S_POWER_EV] & 15;
      a.play(id === 1 ? 'freeze' : id === 3 ? 'fire' : 'power');
      a.vibrate(0.05);
    }
    if (ev & Ev.POINT) {
      const mine = this.mode === 'local' || this.cur[S_POINT_WINNER] === this.myTeam();
      a.play(mine ? 'cheer' : 'ooh', 0.8);
      if (mine) a.vibrate(0.06);
    }
    if (ev & Ev.POWER) {
      const pe = this.cur[S_POWER_EV];
      const id = pe & 15;
      if (id) {
        this.message.string = t(`power.${id}`);
        punch(this.message.node, 1.8);
        this.kick(10, 0.2);
      }
    }
    if (ev & Ev.FIRE_HIT) this.kick(16, 0.25);
    if (ev & Ev.SMASH) this.kick(14, 0.22);
    else if (ev & Ev.KICK_HIT) this.kick(ev & Ev.HEAD_SHOT ? 7 : 5, 0.12);
    else if (ev & Ev.POINT) this.kick(8, 0.18);
    if (ev & Ev.POINT) {
      const pw = this.cur[S_POINT_WINNER];
      if (pw >= 0) this.matchView.celebrate(pw, this.cur);
      // Bots talk back: gloat after scoring, sulk after conceding.
      if (this.mode === 'bot' && pw >= 0 && !this.tutorial) this.botSays(botReactsToPoint(pw !== this.myTeam()), 0.7 + Math.random() * 0.5);
      this.confetti.burst(0, this.visH / 2 - 140);
      this.matchView.crowd?.celebrate();
    }
    if (ev & Ev.END) {
      const w = this.cur[S_WINNER];
      const won = w === this.myTeam();
      // Rankings: the server rates the match when both teams report the same winner.
      if (this.mode === 'online') this.online?.reportResult(w);
      this.finish(won);
    }
  }

  /** Match over: rewards (real, saved), then the result screen. */
  /**
   * Leaving an online match from the pause panel. A loss with no coins, xp or
   * cards (no farming by quitting early); closing the connection makes the server
   * rate it a loss too, and a real opponent wins by forfeit.
   */
  private leaveOnline(): void {
    this.pause.hide();
    if (!this.running || this.mode !== 'online' || this.result.visible) return;
    this.finish(false, t('online.youLeft'), true);
  }

  private finish(won: boolean, title?: string, forfeit = false): void {
    this.running = false;
    this.pause.hide();
    this.emotes.hide();
    setShown(this.chatBtn, false);
    this.touch.reset();
    this.touch.setVisible(false);
    this.message.string = '';
    const mode: ResultMode = this.mode;
    this.audio.setLoop(null);
    this.audio.play(mode === 'local' || won ? 'win' : 'lose');
    // Friendly room matches: a little coin and xp, never trophies.
    const full = rewardFor(mode, won, this.difficulty);
    const base = forfeit ? { ...full, coins: 0, xp: 0 } : full;
    const friendly = mode === 'online' && !!this.online?.friendly;
    const reward = mode === 'local' ? null : applyReward(this.profile, friendly ? { ...base, trophies: 0, coins: Math.round(base.coins / 3), xp: Math.round(base.xp / 2) } : base, mode, won);
    // Club Card: +50% match coins.
    if (reward && reward.coins > 0 && clubActive(this.profile)) {
      const extra = Math.floor(reward.coins / 2);
      grantExtra(this.profile, extra, 0);
      reward.coins += extra;
    }
    this.lastReward = { coins: reward?.coins ?? 0, trophies: reward?.trophies ?? 0 };
    if (this.tutorial) {
      title = t(won ? 'tut.won' : 'tut.lost');
      this.endTutorial(false);
    }
    // Arena: tokens for a win; the title tells the challenge result.
    if (this.arenaTier >= 0) {
      const gained = finishArena(this.profile, this.arenaTier, won);
      title = won ? t('arena.win', { n: gained }) : t('arena.lose');
      this.arenaTier = -1;
    }
    // Daily quests + win streak.
    const mySeat = mode === 'online' && this.online ? this.online.seat : 0;
    const myPoints = this.myTeam() === 0 ? this.cur[S_SCORE_A] : this.cur[S_SCORE_B];
    const streakPrize = recordMatch(this.profile, mode, won, myPoints);
    if (mode !== 'local') {
      const mb = playerBase(mySeat);
      spendPowers(this.profile, this.myLoad, [this.cur[mb + P_USES], this.cur[mb + P_USES2]]);
    }
    const granted = streakPrize ? grantPrize(this.profile, streakPrize) : null;
    // Cards for playing (the play-based path): owned characters and unlocked accessories.
    const drops = mode === 'local' || forfeit ? [] : matchCards(this.profile, won);
    const cardsText = drops
      .map((d) => {
        const name = d.key.startsWith('char:') ? ROSTER[Number(d.key.slice(5))].id : t(`acc.cat.${accDef(d.key)?.cat ?? 'glasses'}`);
        return `${name.charAt(0).toLocaleUpperCase()}${name.slice(1)} +${d.n}`;
      })
      .join(', ');
    const streakText = streakPrize ? `${t('streak.title', { n: daily(this.profile).streakWins })}: ${prizeLook(streakPrize).text}` : '';
    const myName = this.profile.name;
    const oppName = this.online ? shownName(this.online.opponent.name) : mode === 'bot' ? this.oppName : '2';
    const seat = this.myTeam();
    const me = this.profile.look;
    const opp = this.online ? this.oppLook(this.online.opponent) : 1;
    const doublesOnline = (mode === 'online' && (this.online?.players.length ?? 0) === 4) || (mode === 'bot' && this.doubles);
    const info = {
      won: mode === 'local' ? true : won,
      title: mode === 'local' ? t('msg.playerWins', { n: this.cur[S_WINNER] + 1 }) : title,
      scoreA: this.cur[S_SCORE_A],
      scoreB: this.cur[S_SCORE_B],
      lookA: mode === 'online' && seat === 1 ? opp : me,
      lookB: mode === 'online' ? (seat === 1 ? me : opp) : mode === 'bot' ? (me + 1) % ROSTER.length : 1,
      nameA: mode === 'local' ? '1' : doublesOnline ? this.sideName(0) : mode === 'online' && seat === 1 ? oppName : myName,
      streak: streakText,
      cards: cardsText ? `${t('result.cards')}: ${cardsText}` : '',
      nameB: mode === 'local' ? '2' : doublesOnline ? this.sideName(1) : mode === 'online' && seat === 1 ? myName : oppName,
      // Online opponents (1v1) can be reported or blocked from here.
      reportName: mode === 'online' && !doublesOnline ? this.online?.opponent.name : undefined,
      reward,
    };
    this.games.sync();
    const show = () => {
      this.result.open(info);
      if (granted?.pack) this.packOpen.open(this.profile, granted.pack, granted.fresh, granted.packId);
      else maybeAskReview(this.profile.wins, won && mode === 'online' && !this.tutorial);
    };
    // Interstitial before the result (genre habit), never in the first matches,
    // then every other match; never for players who removed ads.
    if (mode !== 'local' && this.adBreakAfter(this.profile.wins + this.profile.losses)) {
      void this.adBreak().then(show);
    } else show();
    this.closeOnline();
  }

  /** True when the match that brings the total to `played` ends with an ad break. */
  private adBreakAfter(played: number): boolean {
    return !adFree(this.profile) && played > INTERSTITIAL_FREE_MATCHES && played % INTERSTITIAL_EVERY === 0;
  }

  /** At kick-off: if this match ends with an ad break, make sure an ad is loading now, not after it. */
  private prepareAdBreak(): void {
    if (this.adBreakAfter(this.profile.wins + this.profile.losses + 1)) this.ads.prepareBreak();
  }

  /**
   * The between-matches ad: the plain interstitial when one is loaded, else a
   * rewarded interstitial behind its intro (opt-out, +AD_BREAK_COINS when watched).
   * The intro came first until 3 Dec: most players skipped it, so breaks showed
   * no ad at all while loaded interstitials waited unused.
   */
  private async adBreak(): Promise<void> {
    if (await this.ads.showInterstitial()) return;
    if (!this.ads.rewardedInterstitialReady()) return;
    let p = this.livePops.get('adBreak') as AdBreakPopup | undefined;
    if (!p) {
      p = this.popMakers.adBreak() as AdBreakPopup;
      this.livePops.set('adBreak', p);
      p.layout(this.frame());
      this.refreshScreens();
    }
    if (!(await p.ask(AD_BREAK_COINS))) return;
    if (await this.ads.showRewardedInterstitial()) {
      grantExtra(this.profile, AD_BREAK_COINS, 0);
      this.audio.play('reward');
      this.home.setProfile(this.profile);
    }
  }

  /** Rewarded ad from the result screen: doubles the coins or wins back the trophies. */
  private async watchAd(kind: 'double' | 'recover'): Promise<boolean> {
    // Club Card: rewarded offers without the video.
    const ok = clubActive(this.profile) || (await this.ads.showRewarded(kind));
    if (!ok) return false;
    const r = this.lastReward;
    if (kind === 'double') grantExtra(this.profile, r.coins, 0);
    else grantExtra(this.profile, 0, -r.trophies);
    this.lastReward = { coins: 0, trophies: 0 };
    return true;
  }

  /** Held keys plus taps that began and ended within the current tick. */
  private keyInput(p: number): number {
    return this.keys[p] | this.tapsLive[p];
  }

  private kick(power: number, time: number): void {
    if (power >= this.shakePower || this.shakeTime <= 0) {
      this.shakePower = power;
      this.shakeTime = time;
    }
  }

  private updateShake(dt: number): void {
    if (this.shakeTime <= 0) return;
    this.shakeTime -= dt;
    if (this.shakeTime <= 0) {
      this.matchView.shake(0, 0);
      return;
    }
    const p = this.shakePower * (this.shakeTime / 0.22);
    this.matchView.shake((Math.random() * 2 - 1) * p, (Math.random() * 2 - 1) * p);
  }

  private updateHud(): void {
    const s = this.cur;
    // My power meter (the controls only redraw when it changes).
    const seat = this.mode === 'online' && this.online ? this.online.seat : 0;
    const mb = playerBase(seat);
    if (this.myLoad[0] || this.myLoad[1]) this.touch.setMeter(s[mb + P_METER] / METER_MAX, s[mb + P_USES] > 0, s[mb + P_USES2] > 0);
    if (s[S_SCORE_A] !== this.shownScoreA) {
      this.shownScoreA = s[S_SCORE_A];
      this.board.scoreA.string = String(this.shownScoreA);
    }
    if (s[S_SCORE_B] !== this.shownScoreB) {
      this.shownScoreB = s[S_SCORE_B];
      this.board.scoreB.string = String(this.shownScoreB);
    }
    const secs = Math.ceil(s[S_TIME_LEFT] / TICK_RATE);
    if (secs !== this.shownSeconds) {
      this.shownSeconds = secs;
      const m = Math.floor(secs / 60);
      const r = secs % 60;
      this.board.timer.string = `${m}:${r < 10 ? '0' : ''}${r}`;
    }
    const phase = s[S_PHASE];
    const kickoff = phase === Phase.READY && s[S_SCORE_A] + s[S_SCORE_B] === 0 && s[S_PHASE_TIMER] > READY_TICKS;
    const count = kickoff ? Math.ceil(s[S_PHASE_TIMER] / TICK_RATE) : 0;
    const key = phase * 4 + s[S_POINT_REASON] + (s[S_GOLDEN] ? 100 : 0) + count * 1000;
    if (key !== this.shownPhase) {
      this.shownPhase = key;
      if (kickoff) {
        this.message.string = String(count);
        this.audio.play('beep', 0.8);
      }
      else if (phase === Phase.READY) {
        this.message.string = s[S_GOLDEN] ? t('hud.goldenPoint') : t('hud.go');
        this.audio.play('go', 0.6);
      }
      else if (phase === Phase.POINT) {
        const r = s[S_POINT_REASON];
        this.message.string = r === Reason.BOUNCES ? t('reason.bounces') : r === Reason.TOUCHES ? t('reason.touches') : t('msg.point');
      } else this.message.string = '';
      if (this.message.string) punch(this.message.node, kickoff ? 2.4 : 1.9);
    }
  }

  // ---------------------------------------------------------------- input

  private bindInput(): void {
    input.on(Input.EventType.TOUCH_START, this.onTouchStart, this);
    input.on(Input.EventType.TOUCH_MOVE, this.onTouchMove, this);
    input.on(Input.EventType.TOUCH_END, this.onTouchEnd, this);
    input.on(Input.EventType.TOUCH_CANCEL, this.onTouchEnd, this);
    input.on(Input.EventType.KEY_DOWN, this.onKeyDown, this);
    input.on(Input.EventType.KEY_UP, this.onKeyUp, this);
  }

  /** Converts a touch to canvas-centered UI coordinates (no allocation). */
  private toLocal(e: EventTouch): Vec2 {
    e.getUILocation(this.touchPos);
    this.touchPos.x -= this.visW / 2;
    this.touchPos.y -= this.visH / 2;
    return this.touchPos;
  }

  /** Canvas centre in world space (UI buttons compare world positions against it). */
  private canvasOrigin(): Vec3 {
    return this.node.getWorldPosition(this.origin);
  }

  private onTouchStart(e: EventTouch): void {
    const p = this.toLocal(e);
    const id = e.getID() ?? 0;
    const o = this.canvasOrigin();
    for (const s of this.screens) {
      if (s.visible) {
        // A tap outside the quick-chat panel closes it.
        if (!s.group.down(id, p.x, p.y, o) && s === this.emotes) this.emotes.hide();
        return; // a visible screen owns the touch
      }
    }
    if (this.tutorial && this.tutorial.group.down(id, p.x, p.y, o)) return;
    if (this.running && !this.paused) {
      const cb = this.chatBtn.position;
      if (isShown(this.chatBtn) && Math.abs(p.x - cb.x) < 56 && Math.abs(p.y - cb.y) < 56) {
        this.toggleEmotes();
        return;
      }
      const bp = this.pauseBtn.position;
      if (isShown(this.pauseBtn) && Math.abs(p.x - bp.x) < 60 && Math.abs(p.y - bp.y) < 60) {
        this.setPaused(true);
        return;
      }
      this.touch.onTouchStart(id, p.x, p.y);
    }
  }

  private onTouchMove(e: EventTouch): void {
    const p = this.toLocal(e);
    const id = e.getID() ?? 0;
    const o = this.canvasOrigin();
    for (const s of this.screens) if (s.visible) s.group.move(id, p.x, p.y, o);
    if (this.running && !this.paused) this.touch.onTouchMove(id, p.x, p.y);
  }

  private onTouchEnd(e: EventTouch): void {
    const p = this.toLocal(e);
    const id = e.getID() ?? 0;
    const o = this.canvasOrigin();
    for (const s of this.screens) if (s.visible) s.group.up(id, p.x, p.y, o);
    this.tutorial?.group.up(id, p.x, p.y, o);
    this.touch.onTouchEnd(id);
  }

  private onKeyDown(e: EventKeyboard): void {
    this.setKey(e.keyCode, true);
    if (e.keyCode === KeyCode.F3) {
      this.statsOn = !this.statsOn;
      if (this.statsOn) profiler.showStats();
      else profiler.hideStats();
    } else if (e.keyCode === KeyCode.MOBILE_BACK) {
      this.onBack();
    } else if (e.keyCode === KeyCode.ESCAPE && this.running && !this.result.visible) {
      this.setPaused(!(this.paused || this.pause.visible));
    }
  }

  private onKeyUp(e: EventKeyboard): void {
    this.setKey(e.keyCode, false);
  }

  /**
   * P1: A/D move, W jump, S/Space shot, E lob, Q / R (or 1 / 2) super powers.
   * P2: arrows move, Up jump, Down/Enter shot, L lob.
   * Keep in sync with the PC controls card (KtInputMap.java).
   */
  private setKey(code: KeyCode, down: boolean): void {
    let p = -1;
    let bit = 0;
    switch (code) {
      case KeyCode.KEY_A: p = 0; bit = In.LEFT; break;
      case KeyCode.KEY_D: p = 0; bit = In.RIGHT; break;
      case KeyCode.KEY_W: p = 0; bit = In.JUMP; break;
      case KeyCode.KEY_S:
      case KeyCode.SPACE: p = 0; bit = In.KICK; break;
      case KeyCode.KEY_E: p = 0; bit = In.LOB; break;
      case KeyCode.KEY_Q:
      case KeyCode.DIGIT_1: p = 0; bit = In.POWER1; break;
      case KeyCode.KEY_R:
      case KeyCode.DIGIT_2: p = 0; bit = In.POWER2; break;
      case KeyCode.ARROW_LEFT: p = 1; bit = In.LEFT; break;
      case KeyCode.ARROW_RIGHT: p = 1; bit = In.RIGHT; break;
      case KeyCode.ARROW_UP: p = 1; bit = In.JUMP; break;
      case KeyCode.ARROW_DOWN:
      case KeyCode.ENTER: p = 1; bit = In.KICK; break;
      case KeyCode.KEY_L: p = 1; bit = In.LOB; break;
      default: return;
    }
    // Against the bot / online, the arrows also drive the local player.
    if (this.mode !== 'local') p = 0;
    if (down) {
      this.keys[p] |= bit;
      this.keyTaps[p] |= bit;
    }
    else this.keys[p] &= ~bit;
  }
}

/** Big in-match text: lands from large and settles with a wobble. */
function punch(n: Node, from: number): void {
  n.setScale(from, from, 1);
  n.angle = -8;
  tween(n)
    .to(0.22, { scale: new Vec3(0.92, 0.92, 1), angle: 3 }, { easing: 'quadIn' })
    .to(0.18, { scale: new Vec3(1, 1, 1), angle: 0 }, { easing: 'backOut' })
    .start();
}
