import { Label, Node } from 'cc';
import { t } from '../../i18n/i18n';
import { hex, makeGraphics, makeNode, setShown } from '../draw';
import { Popup, type PopupHost } from './DailyPopups';
import { Kit, Tones, block, caption, paragraph, textButton } from './kit';
import type { UiButton } from './widgets';

/** What the account window asks the game to do. */
export interface AccountActions {
  /** This account's transfer code (12 digits); rejects when offline. */
  code(): Promise<string>;
  /** Moves the account behind `code` to this phone (the game restarts on success). */
  redeem(code: string): Promise<'ok' | 'bad' | 'tries' | 'offline'>;
  /** Deletes the account everywhere and starts over (the game restarts). */
  deleteAccount(): Promise<boolean>;
}

const DIGITS = 12;

/** Local date and time of a backup. */
function when(ms: number): string {
  // Built by hand: native JS engines ignore toLocaleString options.
  const d = new Date(ms);
  const two = (n: number) => String(n).padStart(2, '0');
  return `${two(d.getDate())}.${two(d.getMonth() + 1)}.${d.getFullYear()} ${two(d.getHours())}:${two(d.getMinutes())}`;
}

/**
 * Account & backup: the progress is backed up to the server; the 12-digit
 * transfer code brings it to a new phone.
 */
export class AccountPopup extends Popup {
  private readonly view: Node;
  private readonly pad: Node;
  private readonly codeLabel: Label;
  private readonly backup: Label;
  private readonly digits: Label[] = [];
  private readonly padStatus: Label;
  private code = '';
  private shownCode = '';
  private confirm = false;
  private busy = false;
  private readonly delBtn: UiButton;
  private delStep = 0;

  constructor(parent: Node, host: PopupHost, private readonly actions: AccountActions) {
    super('Account', parent, t('account.title'), 1200, 720, host);

    // -- my account
    this.view = makeNode('View', this.body);
    const dark = hex('#2E3A52');
    const head = caption(this.view, t('account.yourCode'), 32, 900, dark);
    head.enableShadow = false;
    head.outlineWidth = 0;
    head.node.setPosition(0, 215);
    const box = makeNode('CodeBox', this.view, 760, 120);
    box.setPosition(0, 120);
    block(makeGraphics('Bg', box), 760, 120, Tones.slate, 18, 6);
    this.codeLabel = caption(box, '…', 64, 720, Kit.amber);
    const hint = paragraph(this.view, t('account.codeHint'), 26, 1000, 2, dark);
    hint.enableShadow = false;
    hint.outlineWidth = 0;
    hint.node.setPosition(0, 25);
    this.backup = caption(this.view, '', 26, 1000, hex('#3C7A2A'));
    this.backup.enableShadow = false;
    this.backup.outlineWidth = 0;
    this.backup.node.setPosition(0, -45);
    textButton(this.group, this.view, t('account.copy'), 300, 78, Tones.amber, () => this.copy()).node.setPosition(-200, -150);
    textButton(this.group, this.view, t('account.load'), 360, 78, Tones.lime, () => this.showPad()).node.setPosition(200, -150);
    // Account deletion (store rule): asks twice.
    this.delBtn = textButton(this.group, this.view, t('account.delete'), 300, 56, Tones.slate, () => this.deleteTap());
    this.delBtn.node.setPosition(0, -235);
    this.delBtn.label.color = hex('#FF8A80');

    // -- enter a code from another phone
    this.pad = makeNode('Pad', this.body);
    const ph = caption(this.pad, t('account.enter'), 30, 620, dark);
    ph.enableShadow = false;
    ph.outlineWidth = 0;
    ph.node.setPosition(-250, 215);
    for (let i = 0; i < DIGITS; i++) {
      const b = makeNode('Digit', this.pad, 46, 72);
      // Groups of four, clear of the keypad.
      b.setPosition(-545 + i * 50 + Math.floor(i / 4) * 16, 130);
      block(makeGraphics('Bg', b), 46, 72, Tones.slate, 10, 4);
      this.digits.push(caption(b, '', 40, 42));
    }
    this.padStatus = paragraph(this.pad, '', 26, 640, 3, hex('#B3261E'));
    this.padStatus.enableShadow = false;
    this.padStatus.outlineWidth = 0;
    this.padStatus.node.setPosition(-250, 10);
    const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '⌫', '0', '✓'];
    keys.forEach((k, i) => {
      const x = 230 + (i % 3) * 130;
      const y = 195 - Math.floor(i / 3) * 104;
      const tone = k === '✓' ? Tones.lime : k === '⌫' ? Tones.amber : Tones.slate;
      textButton(this.group, this.pad, k, 114, 90, tone, () => this.key(k)).node.setPosition(x, y);
    });
    textButton(this.group, this.pad, t('room.back'), 300, 70, Tones.slate, () => this.showView()).node.setPosition(-250, -200);
  }

  open(): void {
    super.open();
    this.showView();
    if (!this.shownCode) {
      this.actions
        .code()
        .then((c) => {
          this.shownCode = c;
          this.codeLabel.string = `${c.slice(0, 4)} ${c.slice(4, 8)} ${c.slice(8)}`;
          this.refresh(); // getting the code also backed the progress up
        })
        .catch(() => (this.codeLabel.string = t('rank.offline')));
    }
  }

  refresh(): void {
    const at = this.host.profile().cloudAt;
    this.backup.string = at ? t('account.lastBackup', { t: when(at) }) : t('account.noBackup');
  }

  private deleteTap(): void {
    if (this.busy) return;
    if (this.delStep === 0) {
      this.delStep = 1;
      this.delBtn.label.string = t('account.deleteSure');
      this.backup.string = t('account.deleteWarn');
      this.backup.color = hex('#B3261E');
      return;
    }
    this.busy = true;
    this.actions
      .deleteAccount()
      .then((ok) => {
        if (!ok) this.backup.string = t('rank.offline');
      })
      .catch(() => (this.backup.string = t('rank.offline')))
      .finally(() => (this.busy = false));
  }

  private showView(): void {
    this.delStep = 0;
    this.delBtn.label.string = t('account.delete');
    this.backup.color = hex('#3C7A2A');
    setShown(this.view, true);
    setShown(this.pad, false);
    this.refresh();
  }

  private showPad(): void {
    this.code = '';
    this.confirm = false;
    this.padStatus.string = '';
    this.draw();
    setShown(this.view, false);
    setShown(this.pad, true);
  }

  private copy(): void {
    if (!this.shownCode) return;
    const g = globalThis as { jsb?: { copyTextToClipboard?: (s: string) => void }; navigator?: { clipboard?: { writeText(s: string): Promise<void> } } };
    if (g.jsb?.copyTextToClipboard) g.jsb.copyTextToClipboard(this.shownCode);
    else void g.navigator?.clipboard?.writeText(this.shownCode).catch(() => {});
    this.say(t('account.copied'));
  }

  private key(k: string): void {
    if (this.busy) return;
    if (k === '⌫') {
      this.code = this.code.slice(0, -1);
      this.confirm = false;
    } else if (k === '✓') {
      if (this.code.length !== DIGITS) {
        this.padStatus.string = t('account.short');
        return;
      }
      // Moving an account replaces what is on this phone: ask once more.
      if (!this.confirm) {
        this.confirm = true;
        this.padStatus.string = t('account.confirm');
        return;
      }
      this.busy = true;
      this.padStatus.string = t('online.connecting');
      this.actions
        .redeem(this.code)
        .then((r) => {
          this.padStatus.string = r === 'ok' ? '' : t(`account.${r}`);
        })
        .finally(() => {
          this.busy = false;
          this.confirm = false;
        });
      return;
    } else if (this.code.length < DIGITS) {
      this.code += k;
      this.confirm = false;
    }
    this.padStatus.string = '';
    this.draw();
  }

  private draw(): void {
    this.digits.forEach((d, i) => (d.string = this.code[i] ?? ''));
  }
}
