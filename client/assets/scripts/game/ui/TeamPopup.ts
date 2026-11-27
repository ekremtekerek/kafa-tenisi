import { Node } from 'cc';
import { t } from '../../i18n/i18n';
import { type IconName, hex, icon, makeGraphics, makeNode } from '../draw';
import { Kit, Tones, block, caption, paragraph, textButton } from './kit';
import { Popup, type PopupHost } from './DailyPopups';

/** The 2v2 ways to play. */
export interface TeamActions {
  /** You + a bot mate against two bots (offline). */
  bots(): void;
  /** Online: random mate and opponents. */
  random(): void;
  /** Online: team up with a friend (room code), then find opponents. */
  party(): void;
  /** Online: four friends, one room code, a friendly match. */
  friendly(): void;
  /** Two players on one phone (1v1). */
  local(): void;
}

const CARD_W = 290;
const CARD_H = 470;

/** 2v2 hub: four mode cards and the same-phone 1v1 link. */
export class TeamPopup extends Popup {
  constructor(parent: Node, host: PopupHost, actions: TeamActions) {
    super('Team', parent, t('team.title'), 1340, 700, host);
    const cards: [string, string, IconName, () => void, 'lime' | 'ad'][] = [
      ['team.bots', 'team.botsDesc', 'play', () => this.go(actions.bots), 'lime'],
      ['team.random', 'team.randomDesc', 'league', () => this.go(actions.random), 'ad'],
      ['team.party', 'team.partyDesc', 'friends', () => this.go(actions.party), 'ad'],
      ['team.friendly', 'team.friendlyDesc', 'team', () => this.go(actions.friendly), 'ad'],
    ];
    cards.forEach(([title, desc, art, go, tone], i) => {
      const n = makeNode('Card', this.body, CARD_W, CARD_H);
      n.setPosition((i - 1.5) * (CARD_W + 26), 30);
      block(makeGraphics('Bg', n), CARD_W, CARD_H, { top: hex('#3BA9FF'), mid: hex('#1F86E0'), low: hex('#0F4E94') }, 18, 6);
      caption(n, t(title).toLocaleUpperCase(), 32, CARD_W - 24, Kit.amber).node.setPosition(0, CARD_H / 2 - 44);
      icon(art, n, 170).setPosition(0, 70);
      paragraph(n, t(desc), 24, CARD_W - 34, 4).node.setPosition(0, -78);
      const b = textButton(this.group, n, t('team.go').toLocaleUpperCase(), CARD_W - 50, 74, tone === 'lime' ? Tones.lime : Tones.amber, go);
      b.node.setPosition(0, -CARD_H / 2 + 56);
    });
    const local = textButton(this.group, this.body, t('team.local'), 420, 60, Tones.slate, () => this.go(actions.local));
    local.node.setPosition(0, -CARD_H / 2 - 18);
  }

  private go(fn: () => void): void {
    this.hide();
    fn();
  }

  refresh(): void {}
}
