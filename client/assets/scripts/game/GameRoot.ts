import {
  Component,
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
  _decorator,
  game,
  input,
  profiler,
  sys,
  view,
} from 'cc';
import { currentIsRtl, initI18n, t } from '../i18n/i18n';
import { serverUrl } from '../net/config';
import { OnlineMatch, type OnlineStatus } from '../net/online';
import { Bot, BotLevels } from '../sim/bot';
import { TICK_RATE } from '../sim/constants';
import { In } from '../sim/input';
import { resetMatch, step } from '../sim/match';
import {
  Ev,
  Phase,
  Reason,
  S_EVENTS,
  S_GOLDEN,
  S_PHASE,
  S_POINT_REASON,
  S_SCORE_A,
  S_SCORE_B,
  S_TIME_LEFT,
  S_WINNER,
  createState,
} from '../sim/state';
import { hex, label, makeNode } from './draw';
import { MatchView, makeBackground, paintBackground } from './MatchView';
import { TouchControls } from './TouchControls';
import { Overlay, UiButton } from './Ui';

const { ccclass } = _decorator;

const DESIGN_W = 1280;
const DESIGN_H = 720;
const STEP = 1 / TICK_RATE;
/** Never simulate more than this many ticks per rendered frame (spiral-of-death guard). */
const MAX_STEPS_PER_FRAME = 5;

type Difficulty = keyof typeof BotLevels;
type Mode = 'bot' | 'local' | 'online';

@ccclass('GameRoot')
export class GameRoot extends Component {
  // Simulation: current + previous state for render interpolation.
  private readonly state = createState();
  private readonly prev = createState();
  /** The state being played/rendered: `state` offline, the rollback state online. */
  private cur: Int32Array = this.state;
  private online: OnlineMatch | null = null;
  private onlineUi!: Overlay;
  private onlineText!: Label;
  private acc = 0;
  private running = false;
  private paused = false;
  private mode: Mode = 'bot';
  private difficulty: Difficulty = 'normal';
  private bot: Bot | null = null;
  private keys = [0, 0];
  /** Two bots playing behind the menu. */
  private demoA: Bot | null = null;
  private demoB: Bot | null = null;
  /** onLoad is async (locale load); update must not run before the scene is built. */
  private ready = false;

  // Scene.
  private sky!: Graphics;
  private matchView!: MatchView;
  private touch!: TouchControls;
  private hud!: Node;
  private scoreA!: Label;
  private scoreB!: Label;
  private timer!: Label;
  private message!: Label;
  private menu!: Overlay;
  private pauseUi!: Overlay;
  private endUi!: Overlay;
  private endTitle!: Label;
  private pauseBtn!: Node;
  private diffButtons: UiButton[] = [];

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
  private statsOn = false;

  async onLoad(): Promise<void> {
    view.setDesignResolutionSize(DESIGN_W, DESIGN_H, ResolutionPolicy.FIXED_HEIGHT);
    // Sim runs at a fixed 60 Hz; rendering interpolates, so 90/120 Hz screens get
    // smoother motion for free. 60 Hz screens are capped by the display/Swappy.
    game.frameRate = 120;

    profiler.hideStats(); // F3 toggles it
    await initI18n();
    this.build();
    this.bindInput();
    game.on(Game.EVENT_HIDE, this.onAppHide, this);
    this.showMenu();
    this.ready = true;
  }

  onDestroy(): void {
    input.off(Input.EventType.TOUCH_START, this.onTouchStart, this);
    input.off(Input.EventType.TOUCH_MOVE, this.onTouchMove, this);
    input.off(Input.EventType.TOUCH_END, this.onTouchEnd, this);
    input.off(Input.EventType.TOUCH_CANCEL, this.onTouchEnd, this);
    input.off(Input.EventType.KEY_DOWN, this.onKeyDown, this);
    input.off(Input.EventType.KEY_UP, this.onKeyUp, this);
    game.off(Game.EVENT_HIDE, this.onAppHide, this);
  }

  // ---------------------------------------------------------------- build

  private build(): void {
    const root = this.node;
    this.sky = makeBackground(root);
    this.matchView = new MatchView(root);

    this.hud = makeNode('Hud', root);
    const outline = hex('#0B132B');
    this.scoreA = label('ScoreA', this.hud, '0', { size: 64, color: hex('#FF6B57'), outline, outlineWidth: 6, dynamic: true });
    this.scoreB = label('ScoreB', this.hud, '0', { size: 64, color: hex('#2EC4B6'), outline, outlineWidth: 6, dynamic: true });
    this.timer = label('Timer', this.hud, '2:00', { size: 34, outline, outlineWidth: 4, dynamic: true });
    this.message = label('Message', this.hud, '', { size: 56, color: hex('#FFD166'), outline, outlineWidth: 6 });
    this.pauseBtn = makeNode('Pause', this.hud, 84, 84);
    label('Glyph', this.pauseBtn, 'II', { size: 40, outline, outlineWidth: 4 });

    this.touch = new TouchControls(root);

    this.buildMenu(root);
    this.buildPause(root);
    this.buildEnd(root);
    this.buildOnline(root);
    this.relayout(true);
  }

  private buildMenu(root: Node): void {
    const m = new Overlay('Menu', root, 90);
    m.text(t('app.title'), 0, 250, 92, hex('#FFD166'));
    m.button(t('menu.online'), 0, 125, 460, 100, () => this.startOnline(), 44);
    m.button(t('menu.vsBot'), 0, 10, 420, 86, () => this.startMatch('bot'), 38);
    m.text(t('menu.difficulty'), 0, -62, 26);
    const levels: Difficulty[] = ['easy', 'normal', 'hard'];
    this.diffButtons = levels.map((d, i) =>
      m.button(t(`diff.${d}`), (i - 1) * 190 * (currentIsRtl() ? -1 : 1), -122, 170, 64, () => this.setDifficulty(d), 28),
    );
    m.button(t('menu.twoPlayers'), 0, -240, 420, 86, () => this.startMatch('local'), 38);
    this.menu = m;
    this.setDifficulty(this.difficulty);
  }

  private buildPause(root: Node): void {
    const p = new Overlay('PauseMenu', root);
    p.text(t('btn.pause'), 0, 140, 72);
    p.button(t('btn.resume'), 0, 10, 380, 92, () => this.setPaused(false), 38);
    p.button(t('btn.menu'), 0, -110, 380, 92, () => this.showMenu(), 38);
    this.pauseUi = p;
  }

  private buildEnd(root: Node): void {
    const e = new Overlay('EndMenu', root, 120);
    this.endTitle = e.text('', 0, 150, 80, hex('#FFD166'));
    e.button(t('btn.rematch'), 0, 0, 380, 92, () => this.startMatch(this.mode), 38);
    e.button(t('btn.menu'), 0, -120, 380, 92, () => this.showMenu(), 38);
    this.endUi = e;
  }

  private buildOnline(root: Node): void {
    const o = new Overlay('OnlineMenu', root, 120);
    this.onlineText = o.text('', 0, 80, 52);
    o.button(t('btn.menu'), 0, -90, 380, 92, () => this.showMenu(), 38);
    this.onlineUi = o;
  }

  private relayout(force = false): void {
    const vs = view.getVisibleSize();
    if (!force && vs.width === this.visW && vs.height === this.visH) return;
    this.visW = vs.width;
    this.visH = vs.height;
    paintBackground(this.sky, vs.width, vs.height);
    this.matchView.layout(vs.width, vs.height);
    this.touch.layout(vs.width, vs.height, this.mode === 'local');

    const top = vs.height / 2;
    // RTL locales mirror the HUD reading order; player sides stay physical.
    this.scoreA.node.setPosition(-110, top - 60);
    this.scoreB.node.setPosition(110, top - 60);
    this.timer.node.setPosition(0, top - 60);
    this.message.node.setPosition(0, 120);
    const pauseX = currentIsRtl() ? vs.width / 2 - 60 : -vs.width / 2 + 60;
    this.pauseBtn.setPosition(pauseX, top - 56);
  }

  // ---------------------------------------------------------------- flow

  private setDifficulty(d: Difficulty): void {
    this.difficulty = d;
    const levels: Difficulty[] = ['easy', 'normal', 'hard'];
    this.diffButtons.forEach((b, i) => this.menu.setSelected(b, levels[i] === d));
  }

  private showMenu(): void {
    this.closeOnline();
    this.cur = this.state;
    this.matchView.setMarker(-1, '');
    this.onlineUi.show(false);
    this.running = false;
    this.paused = false;
    this.menu.show(true);
    this.pauseUi.show(false);
    this.endUi.show(false);
    this.hud.active = false;
    this.touch.setVisible(false);
    // Idle demo behind the menu: two bots playing (also a free warm-up of the renderer).
    resetMatch(this.state);
    this.prev.set(this.state);
    this.demoA = new Bot(0, BotLevels.normal, 101);
    this.demoB = new Bot(1, BotLevels.normal, 202);
  }

  private startMatch(mode: Mode): void {
    if (mode === 'online') {
      this.startOnline();
      return;
    }
    this.closeOnline();
    this.cur = this.state;
    this.matchView.setMarker(-1, '');
    this.mode = mode;
    this.demoA = null;
    this.demoB = null;
    this.bot = mode === 'bot' ? new Bot(1, BotLevels[this.difficulty], (Date.now() & 0x7fffffff) | 1) : null;
    resetMatch(this.state);
    this.prev.set(this.state);
    this.acc = 0;
    this.keys[0] = 0;
    this.keys[1] = 0;
    this.touch.reset();
    this.shownScoreA = this.shownScoreB = this.shownSeconds = this.shownPhase = -1;
    this.menu.show(false);
    this.endUi.show(false);
    this.pauseUi.show(false);
    this.hud.active = true;
    this.touch.setVisible(true);
    this.touch.layout(this.visW, this.visH, mode === 'local');
    this.pauseBtn.active = true;
    this.running = true;
    this.paused = false;
  }

  // ---------------------------------------------------------------- online

  private startOnline(): void {
    this.closeOnline();
    this.mode = 'online';
    this.running = false;
    this.menu.show(false);
    this.endUi.show(false);
    this.pauseUi.show(false);
    this.onlineUi.show(true);
    // The demo keeps playing behind the "searching" overlay.
    const om = new OnlineMatch({
      onStatus: (st) => this.onOnlineStatus(om, st),
      onMatchStart: (seat) => this.onOnlineStart(om, seat),
    });
    this.online = om;
    void om.connect(serverUrl(sys.isNative));
  }

  private onOnlineStart(om: OnlineMatch, seat: 0 | 1): void {
    if (om !== this.online) return;
    this.demoA = null;
    this.demoB = null;
    this.bot = null;
    this.cur = om.state;
    this.prev.set(this.cur);
    this.acc = 0;
    this.keys[0] = 0;
    this.keys[1] = 0;
    this.touch.reset();
    this.shownScoreA = this.shownScoreB = this.shownSeconds = this.shownPhase = -1;
    this.onlineUi.show(false);
    this.hud.active = true;
    this.pauseBtn.active = false; // a paused peer would freeze the opponent
    this.touch.setVisible(true);
    this.touch.layout(this.visW, this.visH, false);
    this.matchView.setMarker(seat, t('online.you'));
    this.running = true;
    this.paused = false;
  }

  private onOnlineStatus(om: OnlineMatch, st: OnlineStatus): void {
    if (om !== this.online) return;
    const ended = this.endUi.visible;
    switch (st) {
      case 'connecting':
        this.onlineText.string = t('online.connecting');
        break;
      case 'queued':
        this.onlineText.string = t('online.searching');
        break;
      case 'opponentLeft':
        if (this.running && !ended) {
          this.running = false;
          this.showEndTitle(t('online.youWinForfeit'));
        }
        break;
      case 'desync':
      case 'disconnected':
      case 'failed':
        if (ended) break;
        this.running = false;
        this.hud.active = false;
        this.touch.setVisible(false);
        this.onlineText.string = t(st === 'desync' ? 'online.desync' : st === 'failed' ? 'online.failed' : 'online.disconnected');
        this.onlineUi.show(true);
        break;
    }
  }

  private closeOnline(): void {
    if (this.online) {
      this.online.close();
      this.online = null;
    }
  }

  private setPaused(v: boolean): void {
    if (!this.running || this.mode === 'online') return;
    this.paused = v;
    this.pauseUi.show(v);
    this.touch.reset();
    this.acc = 0;
  }

  private onAppHide(): void {
    if (this.running && !this.endUi.visible) this.setPaused(true);
  }

  // ---------------------------------------------------------------- loop

  update(dt: number): void {
    if (!this.ready) return;
    this.relayout();
    const demo = this.demoA !== null && this.demoB !== null;
    if ((this.running && !this.paused) || demo) {
      this.acc += Math.min(dt, 0.25);
      let steps = 0;
      let events = 0;
      const om = this.running && this.mode === 'online' ? this.online : null;
      while (this.acc >= STEP && steps < MAX_STEPS_PER_FRAME) {
        if (om) {
          this.prev.set(this.cur);
          if (!om.advance(this.touch.input(0) | this.keys[0])) {
            // Waiting for the peer: hold the frame instead of predicting further.
            this.acc = 0;
            break;
          }
          events |= this.cur[S_EVENTS];
          this.acc -= STEP;
          steps++;
          continue;
        }
        this.prev.set(this.state);
        let ia: number;
        let ib: number;
        if (demo) {
          ia = this.demoA!.think(this.state);
          ib = this.demoB!.think(this.state);
        } else {
          ia = this.touch.input(0) | this.keys[0];
          ib = this.bot ? this.bot.think(this.state) : this.touch.input(1) | this.keys[1];
        }
        step(this.state, ia, ib);
        events |= this.state[S_EVENTS];
        this.acc -= STEP;
        steps++;
      }
      if (steps === MAX_STEPS_PER_FRAME) this.acc = 0;
      if (demo && this.state[S_PHASE] === Phase.END) this.showMenu();
      if (!demo) this.onEvents(events);
    }

    this.updateShake(dt);
    this.matchView.render(this.prev, this.cur, this.acc / STEP, dt);
    if (this.running) this.updateHud();
  }

  private onEvents(ev: number): void {
    if (ev & Ev.SMASH) this.kick(14, 0.22);
    else if (ev & Ev.KICK_HIT) this.kick(5, 0.12);
    else if (ev & Ev.POINT) this.kick(8, 0.18);
    if (ev & Ev.END) this.showEnd();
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
    if (s[S_SCORE_A] !== this.shownScoreA) {
      this.shownScoreA = s[S_SCORE_A];
      this.scoreA.string = String(this.shownScoreA);
    }
    if (s[S_SCORE_B] !== this.shownScoreB) {
      this.shownScoreB = s[S_SCORE_B];
      this.scoreB.string = String(this.shownScoreB);
    }
    const secs = Math.ceil(s[S_TIME_LEFT] / TICK_RATE);
    if (secs !== this.shownSeconds) {
      this.shownSeconds = secs;
      const m = Math.floor(secs / 60);
      const r = secs % 60;
      this.timer.string = `${m}:${r < 10 ? '0' : ''}${r}`;
    }
    const phase = s[S_PHASE];
    const key = phase * 4 + s[S_POINT_REASON] + (s[S_GOLDEN] ? 100 : 0);
    if (key !== this.shownPhase) {
      this.shownPhase = key;
      if (phase === Phase.READY) this.message.string = s[S_GOLDEN] ? t('hud.goldenPoint') : t('hud.ready');
      else if (phase === Phase.POINT) {
        const r = s[S_POINT_REASON];
        this.message.string = r === Reason.BOUNCES ? t('reason.bounces') : r === Reason.TOUCHES ? t('reason.touches') : t('msg.point');
      } else this.message.string = '';
    }
  }

  private showEnd(): void {
    const w = this.cur[S_WINNER];
    let title: string;
    if (this.mode === 'bot') title = w === 0 ? t('msg.youWin') : t('msg.youLose');
    else if (this.mode === 'online' && this.online) title = w === this.online.seat ? t('msg.youWin') : t('msg.youLose');
    else title = t('msg.playerWins', { n: w + 1 });
    this.showEndTitle(title);
  }

  private showEndTitle(title: string): void {
    this.endTitle.string = title;
    this.message.string = '';
    this.touch.reset();
    this.touch.setVisible(false);
    this.endUi.show(true);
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

  private onTouchStart(e: EventTouch): void {
    const p = this.toLocal(e);
    if (this.menu.tap(p.x, p.y) || this.endUi.tap(p.x, p.y) || this.pauseUi.tap(p.x, p.y)) return;
    if (this.running && !this.paused && this.hud.active) {
      const bp = this.pauseBtn.position;
      if (this.pauseBtn.active && Math.abs(p.x - bp.x) < 60 && Math.abs(p.y - bp.y) < 60) {
        this.setPaused(true);
        return;
      }
      this.touch.onTouchStart(e.getID() ?? 0, p.x, p.y);
    }
  }

  private onTouchMove(e: EventTouch): void {
    if (!this.running || this.paused) return;
    const p = this.toLocal(e);
    this.touch.onTouchMove(e.getID() ?? 0, p.x, p.y);
  }

  private onTouchEnd(e: EventTouch): void {
    this.touch.onTouchEnd(e.getID() ?? 0);
  }

  private onKeyDown(e: EventKeyboard): void {
    this.setKey(e.keyCode, true);
    if (e.keyCode === KeyCode.F3) {
      this.statsOn = !this.statsOn;
      if (this.statsOn) profiler.showStats();
      else profiler.hideStats();
    } else if (e.keyCode === KeyCode.ESCAPE && this.running && !this.endUi.visible) {
      this.setPaused(!this.paused);
    }
  }

  private onKeyUp(e: EventKeyboard): void {
    this.setKey(e.keyCode, false);
  }

  /** P1: A/D move, W jump, S/Space shot, E lob. P2: arrows move, Up jump, Down/Enter shot, L lob. */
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
      case KeyCode.KEY_L: p = 1; bit = In.LOB; break;
      case KeyCode.ARROW_LEFT: p = 1; bit = In.LEFT; break;
      case KeyCode.ARROW_RIGHT: p = 1; bit = In.RIGHT; break;
      case KeyCode.ARROW_UP: p = 1; bit = In.JUMP; break;
      case KeyCode.ARROW_DOWN:
      case KeyCode.ENTER: p = 1; bit = In.KICK; break;
      default: return;
    }
    // Against the bot / online, the arrows also drive the local player.
    if (this.mode !== 'local') p = 0;
    if (down) this.keys[p] |= bit;
    else this.keys[p] &= ~bit;
  }
}
