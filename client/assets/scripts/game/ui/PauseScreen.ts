import { Label, Node, UITransform } from 'cc';
import { t } from '../../i18n/i18n';
import { hex, makeGraphics, makeNode, rect, setShown } from '../draw';
import { type Frame, Screen, fit, popIn } from './screen';
import { Styles, Theme } from './theme';
import { type UiButton, button, chunkyBox, text } from './widgets';

/**
 * Pause panel. Offline it pauses (resume / menu). Online nothing can pause (the
 * opponent would freeze): the match keeps running behind it and the panel only
 * offers to leave, which counts as a loss. iOS has no back button, so this is
 * the only way out of an online match there.
 */
export class PauseScreen extends Screen {
  private readonly dim: Node;
  private readonly panel: Node;
  private readonly title: Label;
  private readonly note: Label;
  private readonly menu: UiButton;
  private online = false;

  constructor(parent: Node, onResume: () => void, onMenu: () => void, onLeave: () => void) {
    super('Pause', parent);
    this.dim = rect('Dim', this.root, 10, 10, hex('#0B132B', 170));
    this.panel = makeNode('Panel', this.root, 520, 400);
    chunkyBox(makeGraphics('Box', this.panel), 520, 400, Theme.panel, Theme.inkSoft);
    this.title = fit(text('Title', this.panel, t('btn.pause'), 52), 460);
    this.title.node.setPosition(0, 140);
    this.note = text('Note', this.panel, '', 26);
    this.note.overflow = Label.Overflow.SHRINK;
    this.note.enableWrapText = true;
    this.note.node.getComponent(UITransform)!.setContentSize(460, 80);
    this.note.node.setPosition(0, 70);
    const resume = button(this.group, this.panel, t('btn.resume'), 380, 90, Styles.play, onResume, 36);
    resume.node.setPosition(0, -20);
    fit(resume.label, 350);
    this.menu = button(this.group, this.panel, t('btn.menu'), 380, 80, Styles.grey, () => (this.online ? onLeave() : onMenu()), 32);
    this.menu.node.setPosition(0, -130);
    fit(this.menu.label, 350);
  }

  /** Online: "leave the match?" (it keeps running, leaving is a loss); offline: a real pause. */
  showFor(online: boolean): void {
    this.online = online;
    this.title.string = online ? t('pause.leaveTitle') : t('btn.pause');
    fit(this.title, 460);
    this.note.string = online ? t('pause.leaveNote') : '';
    setShown(this.note.node, online);
    this.menu.label.string = online ? t('pause.leave') : t('btn.menu');
    fit(this.menu.label, 350);
    this.show();
  }

  show(): void {
    super.show();
    popIn(this.panel, 0, 0.8);
  }

  layout(f: Frame): void {
    this.dim.getComponent(UITransform)!.setContentSize(f.w, f.h);
  }
}
