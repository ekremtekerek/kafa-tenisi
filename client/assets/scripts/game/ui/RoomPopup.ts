import { Color, Label, Node } from 'cc';
import { t } from '../../i18n/i18n';
import type { RoomInfo } from '../../net/online';
import type { RoomKind } from '../../net/protocol';
import { ROSTER } from '../../sim/roster';
import { hex, icon, makeGraphics, makeNode, setShown } from '../draw';
import { Kit, Tones, block, caption, paragraph, textButton, wrapWords } from './kit';
import { Popup, type PopupHost } from './DailyPopups';
import type { UiButton } from './widgets';

/** What the room window asks the game to do. */
export interface RoomActions {
  create(kind: RoomKind): void;
  join(kind: RoomKind, code: string): void;
  switchTeam(): void;
  start(): void;
  /** Share an invite link for this room code (system share sheet). */
  invite(code: string): void;
  /** Leave the room / cancel (closing the window). */
  leave(): void;
}

const SLOT_W = 420;
const SLOT_H = 96;
const TEAM_COLORS: [Color, Color] = [hex('#2F6BFF'), hex('#E8413C')];

interface Slot {
  node: Node;
  name: Label;
  char: Label;
  set(name: string, char: string, me: boolean): void;
}

/**
 * Private room for 2v2: create one (and share its 4-digit code) or join with
 * a code. 'party' = you + a friend vs a random team; 'friendly' = four friends.
 */
export class RoomPopup extends Popup {
  private kind: RoomKind = 'party';
  private readonly choose: Node;
  private readonly pad: Node;
  private readonly roomView: Node;
  private readonly digits: Label[] = [];
  private code = '';
  /** The room we are in (for the invite). */
  private roomCode = '';
  private readonly codeLabel: Label;
  private readonly hint: Label;
  private readonly status: Label;
  private readonly teamTitles: Label[] = [];
  private readonly slots: Slot[] = [];
  private readonly startBtn: UiButton;
  private readonly teamBtn: UiButton;

  constructor(parent: Node, host: PopupHost, private readonly actions: RoomActions) {
    super('Room', parent, t('team.party'), 1300, 720, {
      ...host,
      closed: () => {
        actions.leave();
        host.closed();
      },
    });

    // -- choose: create or join
    this.choose = makeNode('Choose', this.body);
    const option = (x: number, title: string, desc: string, art: 'friends' | 'chat', go: () => void, tone: typeof Tones.lime) => {
      const n = makeNode('Opt', this.choose, 520, 440);
      n.setPosition(x, 20);
      block(makeGraphics('Bg', n), 520, 440, { top: hex('#3BA9FF'), mid: hex('#1F86E0'), low: hex('#0F4E94') }, 18, 6);
      caption(n, title.toLocaleUpperCase(), 40, 480, Kit.amber).node.setPosition(0, 170);
      icon(art, n, 170).setPosition(0, 40);
      paragraph(n, desc, 24, 470, 2).node.setPosition(0, -72);
      textButton(this.group, n, title.toLocaleUpperCase(), 420, 76, tone, go).node.setPosition(0, -165);
    };
    option(-290, t('room.create'), t('room.createDesc'), 'friends', () => actions.create(this.kind), Tones.lime);
    option(290, t('room.join'), t('room.joinDesc'), 'chat', () => this.showPad(), Tones.amber);

    // -- keypad: 4-digit code
    this.pad = makeNode('Pad', this.body);
    caption(this.pad, t('room.enterCode'), 34, 600, Kit.amber).node.setPosition(-300, 190);
    for (let i = 0; i < 4; i++) {
      const box = makeNode('Digit', this.pad, 110, 130);
      box.setPosition(-465 + i * 125, 40);
      block(makeGraphics('Bg', box), 110, 130, Tones.slate, 16, 5);
      this.digits.push(caption(box, '', 76, 100));
    }
    const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '⌫', '0', '✓'];
    keys.forEach((k, i) => {
      const x = 170 + (i % 3) * 140;
      const y = 200 - Math.floor(i / 3) * 112;
      const tone = k === '✓' ? Tones.lime : k === '⌫' ? Tones.amber : Tones.slate;
      textButton(this.group, this.pad, k, 124, 96, tone, () => this.key(k)).node.setPosition(x, y);
    });
    textButton(this.group, this.pad, t('room.back'), 300, 70, Tones.slate, () => this.showChoose()).node.setPosition(-300, -150);

    // -- the room
    this.roomView = makeNode('RoomView', this.body);
    this.codeLabel = caption(this.roomView, '', 64, 700, Kit.amber);
    this.codeLabel.node.setPosition(-150, 215);
    textButton(this.group, this.roomView, t('room.invite').toLocaleUpperCase(), 300, 74, Tones.lime, () => {
      if (this.roomCode) actions.invite(this.roomCode);
    }).node.setPosition(370, 215);
    this.hint = paragraph(this.roomView, '', 26, 1100, 2);
    this.hint.node.setPosition(0, 160);
    for (let team = 0; team < 2; team++) {
      const title = caption(this.roomView, '', 30, SLOT_W, TEAM_COLORS[team]);
      title.node.setPosition(team === 0 ? -250 : 250, 105);
      this.teamTitles.push(title);
      for (let k = 0; k < 2; k++) this.slots.push(this.makeSlot(team === 0 ? -250 : 250, 35 - k * (SLOT_H + 14), TEAM_COLORS[team]));
    }
    this.status = caption(this.roomView, '', 30, 1100, Kit.amber);
    this.status.node.setPosition(0, -150);
    this.teamBtn = textButton(this.group, this.roomView, t('room.switchTeam'), 340, 78, Tones.amber, () => actions.switchTeam());
    this.teamBtn.node.setPosition(-200, -226);
    this.startBtn = textButton(this.group, this.roomView, '', 340, 78, Tones.lime, () => actions.start());
    this.startBtn.node.setPosition(200, -226);
  }

  private makeSlot(x: number, y: number, color: Color): Slot {
    const node = makeNode('Slot', this.roomView, SLOT_W, SLOT_H);
    node.setPosition(x, y);
    block(makeGraphics('Bg', node), SLOT_W, SLOT_H, Tones.slate, 16, 5);
    const stripe = makeGraphics('Stripe', node);
    stripe.fillColor = color;
    stripe.roundRect(-SLOT_W / 2 + 10, -SLOT_H / 2 + 14, 12, SLOT_H - 28, 6);
    stripe.fill();
    const name = caption(node, '', 34, SLOT_W - 80);
    name.node.setPosition(0, 14);
    const char = caption(node, '', 22, SLOT_W - 80, hex('#C9D6FF'));
    char.node.setPosition(0, -24);
    return {
      node,
      name,
      char,
      set: (n, c, me) => {
        name.string = n;
        name.color = me ? Kit.amber : hex('#FFFFFF');
        char.string = c;
      },
    };
  }

  /** Opens on the create/join choice for a party or a friendly room. */
  openFor(kind: RoomKind): void {
    this.kind = kind;
    this.title.string = t(kind === 'party' ? 'team.party' : 'team.friendly').toLocaleUpperCase();
    this.showChoose();
    this.open();
  }

  private showChoose(): void {
    setShown(this.choose, true);
    setShown(this.pad, false);
    setShown(this.roomView, false);
  }

  private showPad(): void {
    this.code = '';
    this.drawCode();
    setShown(this.choose, false);
    setShown(this.pad, true);
    setShown(this.roomView, false);
  }

  private key(k: string): void {
    if (k === '⌫') this.code = this.code.slice(0, -1);
    else if (k === '✓') {
      if (this.code.length === 4) this.actions.join(this.kind, this.code);
      else this.say(t('room.codeShort'));
      return;
    } else if (this.code.length < 4) this.code += k;
    this.drawCode();
  }

  private drawCode(): void {
    this.digits.forEach((d, i) => (d.string = this.code[i] ?? ''));
  }

  /** Room update from the server. */
  setRoom(room: RoomInfo): void {
    this.kind = room.kind;
    setShown(this.choose, false);
    setShown(this.pad, false);
    setShown(this.roomView, true);
    const friendly = room.kind === 'friendly';
    this.roomCode = room.code;
    this.codeLabel.string = `${t('room.code')}: ${room.code}`;
    this.hint.string = wrapWords(t(friendly ? 'room.hintFriendly' : 'room.hintParty'), 26, 1100);
    this.teamTitles[0].string = t(friendly ? 'room.teamLeft' : 'room.yourTeam').toLocaleUpperCase();
    this.teamTitles[1].string = friendly ? t('room.teamRight').toLocaleUpperCase() : '';
    // Party: one column of two. Friendly: two teams of two.
    const byTeam: [RoomInfo['members'], RoomInfo['members']] = [[], []];
    room.members.forEach((m) => byTeam[friendly ? m.team : 0].push(m));
    this.slots.forEach((s, i) => {
      const team = i < 2 ? 0 : 1;
      setShown(s.node, friendly || team === 0);
      const m = byTeam[team][i % 2];
      if (m) s.set(m.card.name, cap(ROSTER[m.card.look % ROSTER.length].id), room.members[room.you] === m);
      else s.set(t('room.waiting'), '', false);
    });
    // In a party the single column sits in the middle.
    for (let k = 0; k < 2; k++) this.slots[k].node.setPosition(friendly ? -250 : 0, 35 - k * (SLOT_H + 14));
    this.teamTitles[0].node.setPosition(friendly ? -250 : 0, 105);
    setShown(this.teamBtn.node, friendly);
    const full = friendly ? byTeam[0].length === 2 && byTeam[1].length === 2 : room.members.length === 2;
    setShown(this.startBtn.node, room.host);
    this.startBtn.label.string = t(friendly ? 'room.start' : 'room.find').toLocaleUpperCase();
    this.startBtn.enabled = full;
    this.startBtn.node.setPosition(friendly ? 200 : 0, -226);
    this.status.string = !full ? t('room.needPlayers') : room.host ? '' : t('room.waitHost');
  }

  setStatus(s: string): void {
    this.status.string = s;
  }

  showError(code: string): void {
    this.say(t(`room.err.${code}`));
    if (code === 'notFound' || code === 'full') this.showPad();
  }

  refresh(): void {}
}

function cap(s: string): string {
  return s.charAt(0).toLocaleUpperCase() + s.slice(1);
}
