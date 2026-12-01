import { Color, EditBox, HorizontalTextAlignment, Label, Node, UITransform, VerticalTextAlignment } from 'cc';
import { t } from '../../i18n/i18n';
import type { NameResult } from '../../net/protocol';
import { hex, makeGraphics, makeNode, setShown } from '../draw';
import { Popup, type PopupHost } from './DailyPopups';
import { Tones, block, paragraph, textButton } from './kit';
import type { UiButton } from './widgets';

/**
 * A quick check before asking the server (which applies the full rule,
 * server/src/ranking.ts validName): length, no spaces or ASCII symbols but
 * _ and ., not digits only. No \p{...} regex here: the phone's JS engine
 * cannot parse it and the whole game script fails to load.
 */
const NAME_MAX = 16;
export function nameLooksValid(s: string): boolean {
  const n = Array.from(s).length; // not [...s]: the Cocos build turns string spread into [].concat(s)
  return n >= 3 && n <= NAME_MAX && !/[\s\x00-\x2d\x2f\x3a-\x40\x5b-\x5e\x60\x7b-\x7f]/.test(s) && !/^[0-9._]+$/.test(s);
}

/** What the nickname window asks the game to do. */
export interface NameActions {
  /** Claims the name on the server; rejects when offline. */
  claim(name: string): Promise<NameResult>;
  /** The server took the name: keep it on this phone. */
  done(name: string): void;
}

/**
 * Choose a nickname (after the training match, or by tapping the name plate):
 * the server checks that nobody else has it and, when someone does, offers a
 * few free names like it.
 */
export class NamePopup extends Popup {
  private readonly box: EditBox;
  private readonly status: Label;
  private readonly chips: UiButton[] = [];
  private busy = false;
  private editing = false;

  constructor(parent: Node, host: PopupHost, private readonly actions: NameActions) {
    super('Name', parent, t('name.title'), 1100, 660, host);
    const dark = hex('#2E3A52');
    const hint = paragraph(this.body, t('name.hint'), 30, 960, 2, dark);
    hint.enableShadow = false;
    hint.outlineWidth = 0;
    hint.node.setPosition(0, 190);

    // The field: a slate box with the engine's text input on top (system keyboard).
    const field = makeNode('Field', this.body, 720, 112);
    field.setPosition(0, 85);
    block(makeGraphics('Bg', field), 720, 112, Tones.slate, 18, 6);
    const input = makeNode('Input', field, 680, 96);
    this.box = input.addComponent(EditBox);
    this.box.maxLength = NAME_MAX;
    this.box.inputMode = EditBox.InputMode.SINGLE_LINE;
    this.box.returnType = EditBox.KeyboardReturnType.DONE;
    this.box.placeholder = t('name.placeholder');
    for (const [l, c] of [
      [this.box.textLabel, Color.WHITE],
      [this.box.placeholderLabel, hex('#8C97AD')],
    ] as const) {
      if (!l) continue;
      l.fontSize = 46;
      l.lineHeight = 52;
      l.color = c;
      l.overflow = Label.Overflow.CLAMP;
      l.horizontalAlign = HorizontalTextAlignment.CENTER;
      l.verticalAlign = VerticalTextAlignment.CENTER;
      // The engine pins its labels to the top-left corner: fill the field instead.
      const tr = l.node.getComponent(UITransform)!;
      tr.setAnchorPoint(0.5, 0.5);
      tr.setContentSize(680, 96);
      l.node.setPosition(0, 0);
    }
    input.on(EditBox.EventType.EDITING_DID_BEGAN, () => (this.editing = true));
    input.on(EditBox.EventType.EDITING_DID_ENDED, () => (this.editing = false));
    input.on(EditBox.EventType.TEXT_CHANGED, () => this.tell(''));
    input.on(EditBox.EventType.EDITING_RETURN, () => this.save());
    // Taps reach the game's own button routing too: open the keyboard from there as well.
    this.group.add({ node: field, face: makeNode('Face', field, 720, 112), label: hint, w: 720, h: 112, enabled: true, onTap: () => !this.editing && this.box.focus() });

    this.status = paragraph(this.body, '', 28, 980, 2, hex('#B3261E'));
    this.status.enableShadow = false;
    this.status.outlineWidth = 0;
    this.status.node.setPosition(0, -10);

    for (let i = 0; i < 3; i++) {
      const chip = textButton(this.group, this.body, '', 300, 72, Tones.amber, () => this.pick(i));
      chip.node.setPosition((i - 1) * 330, -105);
      this.chips.push(chip);
    }
    textButton(this.group, this.body, t('name.later'), 300, 84, Tones.slate, () => this.dismiss()).node.setPosition(-210, -215);
    textButton(this.group, this.body, t('name.save'), 360, 84, Tones.lime, () => this.save()).node.setPosition(210, -215);
  }

  open(): void {
    super.open();
    const p = this.host.profile();
    // A default name ("Player4087") is only a placeholder: start empty.
    this.box.string = p.named ? p.name : '';
    this.tell('');
    this.showChips([]);
  }

  refresh(): void {}

  private tell(s: string, ok = false): void {
    this.status.string = s;
    this.status.color = ok ? hex('#3C7A2A') : hex('#B3261E');
  }

  private showChips(names: string[]): void {
    this.chips.forEach((c, i) => {
      c.label.string = names[i] ?? '';
      setShown(c.node, !!names[i]);
    });
  }

  private pick(i: number): void {
    const s = this.chips[i].label.string;
    if (!s) return;
    this.box.string = s;
    this.save();
  }

  private save(): void {
    if (this.busy) return;
    const name = this.box.string.normalize('NFKC').trim();
    if (!nameLooksValid(name)) {
      this.tell(t('name.invalid'));
      return;
    }
    if (this.host.profile().named && name === this.host.profile().name) {
      this.dismiss();
      return;
    }
    this.busy = true;
    this.tell(t('online.connecting'), true);
    this.showChips([]);
    this.actions
      .claim(name)
      .then((r) => {
        if (r.ok) {
          this.actions.done(r.name);
          this.tell(t('name.saved'), true);
          this.dismiss();
          return;
        }
        this.tell(t(r.reason === 'taken' ? 'name.taken' : 'name.invalid', { name }));
        this.showChips(r.suggestions);
      })
      .catch(() => this.tell(t('rank.offline')))
      .finally(() => (this.busy = false));
  }
}

