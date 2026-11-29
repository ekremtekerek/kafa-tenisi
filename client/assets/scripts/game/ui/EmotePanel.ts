import { Label, Node } from 'cc';
import { t } from '../../i18n/i18n';
import { currentIsRtl } from '../../i18n/i18n';
import { EMOJIS, LINES } from '../emotes';
import { makeGraphics, makeNode } from '../draw';
import { Kit, Tones, block, textButton } from './kit';
import { type Frame, Screen, popIn } from './screen';
import type { UiButton } from './widgets';

const EMOJI_D = 88;
const GAP = 12;
const LINE_W = 290;
const LINE_H = 60;
const PAD = 22;
const W = EMOJIS.length / 2 * EMOJI_D + (EMOJIS.length / 2 - 1) * GAP + PAD * 2;
const H = PAD * 2 + EMOJI_D * 2 + GAP + 18 + LINE_H * 3 + GAP * 2 + 18 + 54;

/**
 * In-match quick chat: emojis (taunt, joy, sadness, anger) and short lines,
 * opened from the chat button under the scoreboard corner. The match keeps
 * running underneath; a tap outside closes it.
 */
export class EmotePanel extends Screen {
  private readonly panel: Node;
  private readonly mute: UiButton;
  private muted = false;

  constructor(parent: Node, onPick: (e: number) => void, onMute: (muted: boolean) => void) {
    super('Emotes', parent);
    this.panel = makeNode('Panel', this.root, W, H);
    block(makeGraphics('Box', this.panel), W, H, Tones.slate, 22);
    const top = H / 2 - PAD;
    const cols = EMOJIS.length / 2;
    EMOJIS.forEach((em, i) => {
      const b = textButton(this.group, this.panel, '', EMOJI_D, EMOJI_D, Tones.slate, () => onPick(i));
      const c = Math.floor(i % cols);
      const r = Math.floor(i / cols);
      b.node.setPosition(-W / 2 + PAD + EMOJI_D / 2 + c * (EMOJI_D + GAP), top - EMOJI_D / 2 - r * (EMOJI_D + GAP));
      // Colour emoji glyphs come from the system font on every platform.
      const l = b.label;
      l.useSystemFont = true;
      l.font = null;
      l.isBold = false;
      l.enableOutline = false;
      l.enableShadow = false;
      l.overflow = Label.Overflow.NONE;
      l.fontSize = 56;
      l.lineHeight = 66;
      l.string = em;
    });
    const linesTop = top - EMOJI_D * 2 - GAP - 18;
    LINES.forEach((k, i) => {
      const b = textButton(this.group, this.panel, t(`emote.${k}`), LINE_W, LINE_H, Tones.slate, () => onPick(EMOJIS.length + i));
      const c = i % 2;
      const r = Math.floor(i / 2);
      b.node.setPosition((c === 0 ? -1 : 1) * (LINE_W / 2 + GAP / 2), linesTop - LINE_H / 2 - r * (LINE_H + GAP));
    });
    this.mute = textButton(this.group, this.panel, '', W - PAD * 2, 54, Tones.slate, () => {
      this.muted = !this.muted;
      this.paintMute();
      onMute(this.muted);
    });
    this.mute.node.setPosition(0, -H / 2 + PAD + 27);
    this.paintMute();
  }

  setMuted(v: boolean): void {
    this.muted = v;
    this.paintMute();
  }

  private paintMute(): void {
    this.mute.label.string = t(this.muted ? 'emote.unmute' : 'emote.mute');
    this.mute.label.color = this.muted ? Kit.amber : Kit.rim;
  }

  show(): void {
    super.show();
    popIn(this.panel, 0, 0.7);
  }

  /** Under the chat button, on the same side. */
  layout(f: Frame): void {
    const s = Math.min(1, (f.h - 150) / H, (f.w * 0.6) / W);
    this.panel.setScale(s, s);
    const x = currentIsRtl() ? f.right - 24 - (W * s) / 2 : f.left + 24 + (W * s) / 2;
    this.panel.setPosition(x, f.top - 116 - (H * s) / 2);
  }
}
