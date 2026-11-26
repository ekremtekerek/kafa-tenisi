import { Node, UITransform } from 'cc';
import { t } from '../../i18n/i18n';
import { hex, makeGraphics, makeNode, rect } from '../draw';
import { type Frame, Screen, fit, popIn } from './screen';
import { Styles, Theme } from './theme';
import { button, chunkyBox, text } from './widgets';

/** Pause panel (offline modes only: pausing an online match would freeze the opponent). */
export class PauseScreen extends Screen {
  private readonly dim: Node;
  private readonly panel: Node;

  constructor(parent: Node, onResume: () => void, onMenu: () => void) {
    super('Pause', parent);
    this.dim = rect('Dim', this.root, 10, 10, hex('#0B132B', 170));
    this.panel = makeNode('Panel', this.root, 460, 360);
    chunkyBox(makeGraphics('Box', this.panel), 460, 360, Theme.panel, Theme.inkSoft);
    const title = fit(text('Title', this.panel, t('btn.pause'), 56), 400);
    title.node.setPosition(0, 120);
    const r = button(this.group, this.panel, t('btn.resume'), 360, 90, Styles.play, onResume, 36);
    r.node.setPosition(0, 10);
    fit(r.label, 330);
    const m = button(this.group, this.panel, t('btn.menu'), 360, 80, Styles.grey, onMenu, 32);
    m.node.setPosition(0, -110);
    fit(m.label, 330);
  }

  show(): void {
    super.show();
    popIn(this.panel, 0, 0.8);
  }

  layout(f: Frame): void {
    this.dim.getComponent(UITransform)!.setContentSize(f.w, f.h);
  }
}
