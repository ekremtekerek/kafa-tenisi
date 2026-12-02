import { Graphics, Label, Node } from 'cc';
import { t } from '../../i18n/i18n';
import { leagueOf } from '../../meta/progress';
import type { Board } from '../../net/ranking';
import type { BoardPeriod, BoardRow } from '../../net/protocol';
import { hex, makeGraphics, makeNode, setShown } from '../draw';
import { flagNode, setFlag } from '../flags';
import { Popup, type PopupHost } from './DailyPopups';
import { daysLeft } from './ProgressPopups';
import { Kit, Tones, block, caption, textButton } from './kit';
import { shownName } from '../blocklist';
import type { UiButton } from './widgets';

/** Where the rankings come from (GameRoot keeps the connection). */
export interface BoardSource {
  board(period: BoardPeriod): Promise<Board>;
  /** Google Play Games' leaderboards (Android only). */
  playGames?: () => void;
  /** Report / block window for another player (App Store rule 1.2). */
  moderate?: (name: string) => void;
}

const ROW_W = 1080;
const ROW_H = 54;
const PER_PAGE = 6;
const PERIODS: BoardPeriod[] = ['week', 'month', 'all'];
const MEDALS = ['#FFD23F', '#D9DEE8', '#E39A5B'];

interface RowView {
  /** Report / block this player (hidden on your own row). */
  mod: UiButton;
  /** The player's real name (the label may show "Blocked player"). */
  who: string;
  node: Node;
  bg: Graphics;
  rank: Label;
  flag: Node;
  name: Label;
  league: Label;
  points: Label;
}

/** End of the current UTC week (Monday 00:00) / month. */
function periodEnds(period: BoardPeriod, now: number): number {
  if (period === 'month') {
    const d = new Date(now);
    return Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1);
  }
  const day = Math.floor(now / 86_400_000);
  const monday = Math.floor((day + 3) / 7) * 7 - 3; // day index of this week's Monday
  return (monday + 7) * 86_400_000;
}

/**
 * Rankings (genre style): weekly, monthly and all-time boards of online play,
 * with flags and leagues; the month's top 10 win prizes (inbox).
 */
export class LeaderboardPopup extends Popup {
  private period: BoardPeriod = 'week';
  private readonly tabs: { p: BoardPeriod; b: UiButton }[] = [];
  private readonly rows: RowView[] = [];
  private readonly mine: RowView;
  private readonly info: Label;
  private readonly status: Label;
  private readonly pageLabel: Label;
  private data: Board | null = null;
  private page = 0;
  private loading = 0;

  constructor(parent: Node, host: PopupHost, private readonly source: BoardSource) {
    super('Ranking', parent, t('rank.title'), 1300, 760, host);
    if (source.playGames) textButton(this.group, this.panel, 'Play Games', 220, 58, Tones.lime, source.playGames).node.setPosition(-1300 / 2 + 140, 760 / 2 - 52);
    PERIODS.forEach((p, i) => {
      const b = textButton(this.group, this.body, t(`rank.${p}`).toLocaleUpperCase(), 290, 62, Tones.slate, () => this.setPeriod(p));
      b.node.setPosition((i - 1) * 340, 268);
      this.tabs.push({ p, b });
    });
    this.info = caption(this.body, '', 24, 1100, hex('#2E3A52'));
    this.info.enableShadow = false;
    this.info.outlineWidth = 0;
    this.info.node.setPosition(0, 208);
    for (let i = 0; i < PER_PAGE; i++) this.rows.push(this.makeRow(160 - i * (ROW_H + 4)));
    this.mine = this.makeRow(-268);
    this.status = caption(this.body, '', 34, 900, hex('#2E3A52'));
    this.status.enableShadow = false;
    this.status.outlineWidth = 0;
    this.status.node.setPosition(0, 0);
    const prev = textButton(this.group, this.body, '◀', 80, 56, Tones.slate, () => this.turn(-1));
    prev.node.setPosition(-120, -200);
    const next = textButton(this.group, this.body, '▶', 80, 56, Tones.slate, () => this.turn(1));
    next.node.setPosition(120, -200);
    this.pageLabel = caption(this.body, '', 28, 140, hex('#2E3A52'));
    this.pageLabel.enableShadow = false;
    this.pageLabel.outlineWidth = 0;
    this.pageLabel.node.setPosition(0, -200);
  }

  private makeRow(y: number): RowView {
    const node = makeNode('Row', this.body, ROW_W, ROW_H);
    node.setPosition(0, y);
    const bg = makeGraphics('Bg', node);
    const rank = caption(node, '', 30, 80);
    rank.node.setPosition(-ROW_W / 2 + 56, 0);
    const flag = flagNode(node, '', 36);
    flag.setPosition(-ROW_W / 2 + 140, 0);
    const name = caption(node, '', 30, 470);
    name.node.setPosition(-ROW_W / 2 + 190 + 235, 0);
    const league = caption(node, '', 22, 220, hex('#C9D6FF'));
    league.node.setPosition(220, 0);
    const points = caption(node, '', 30, 160, Kit.amber);
    points.node.setPosition(ROW_W / 2 - 100, 0);
    const v = { node, bg, rank, flag, name, league, points, who: '' } as RowView;
    v.mod = textButton(this.group, node, '⚑', 52, 44, Tones.slate, () => v.who && this.source.moderate?.(v.who));
    v.mod.node.setPosition(ROW_W / 2 - 205, 0);
    return v;
  }

  private fill(v: RowView, r: BoardRow | null, highlight: boolean): void {
    setShown(v.node, !!r);
    if (!r) return;
    v.bg.clear();
    block(v.bg, ROW_W, ROW_H, highlight ? Tones.lime : Tones.slate, 14, 4);
    v.rank.string = r.rank > 0 ? String(r.rank) : '-';
    v.rank.color = r.rank >= 1 && r.rank <= 3 ? hex(MEDALS[r.rank - 1]) : hex('#FFFFFF');
    setFlag(v.flag, r.cc);
    v.who = r.name;
    v.name.string = r.me ? r.name : shownName(r.name);
    setShown(v.mod.node, !r.me && !highlight);
    v.league.string = t(`league.${leagueOf(r.trophies)}`);
    v.points.string = r.points.toLocaleString();
  }

  open(): void {
    super.open();
    this.setPeriod(this.period);
  }

  private setPeriod(p: BoardPeriod): void {
    this.period = p;
    this.page = 0;
    this.data = null;
    this.refresh();
    const ticket = ++this.loading;
    this.status.string = t('online.connecting');
    this.source
      .board(p)
      .then((b) => {
        if (ticket !== this.loading) return;
        this.data = b;
        this.refresh();
      })
      .catch(() => {
        if (ticket !== this.loading) return;
        this.status.string = t('rank.offline');
      });
  }

  private turn(d: number): void {
    const pages = Math.max(1, Math.ceil((this.data?.rows.length ?? 0) / PER_PAGE));
    this.page = Math.max(0, Math.min(pages - 1, this.page + d));
    this.refresh();
  }

  refresh(): void {
    this.tabs.forEach(({ p, b }) => b.node.setScale(p === this.period ? 1.08 : 1, p === this.period ? 1.08 : 1));
    const now = Date.now();
    const left = this.period === 'all' ? '' : ` · ${t('rank.endsIn', { t: daysLeft(periodEnds(this.period, now) - now) })}`;
    this.info.string = `${t(`rank.info.${this.period}`)}${left}`;
    const d = this.data;
    const rows = d ? d.rows.slice(this.page * PER_PAGE, this.page * PER_PAGE + PER_PAGE) : [];
    this.rows.forEach((v, i) => this.fill(v, rows[i] ?? null, !!rows[i]?.me));
    const p = this.host.profile();
    this.fill(this.mine, d ? { rank: d.me.rank, name: p.name, cc: p.cc ?? 'xx', look: p.look, points: d.me.points, trophies: p.trophies, me: true } : null, true);
    if (d) this.status.string = d.rows.length ? '' : t('rank.empty');
    const pages = Math.max(1, Math.ceil((d?.rows.length ?? 0) / PER_PAGE));
    this.pageLabel.string = `${this.page + 1}/${pages}`;
  }
}
