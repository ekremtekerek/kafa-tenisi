import { Color, Label, Node } from 'cc';
import { hex, label, makeNode, roundRect } from './draw';

export interface UiButton {
  readonly node: Node;
  readonly label: Label;
  readonly w: number;
  readonly h: number;
  onTap: () => void;
  selected: boolean;
  readonly bg: Node;
  readonly bgSelected: Node;
}

const BTN_FILL = hex('#FFFFFF');
const BTN_TEXT = hex('#22223B');
const BTN_SEL_FILL = hex('#FFB703');
const BTN_STROKE = hex('#22223B');

/**
 * Minimal immediate UI: overlays are plain nodes at the canvas origin and
 * buttons are hit-tested by GameRoot from the global touch stream, so no
 * Button/Widget components (and no per-frame layout work) are involved.
 */
export class Overlay {
  readonly root: Node;
  readonly buttons: UiButton[] = [];
  private readonly dim: Node;

  constructor(name: string, parent: Node, dimAlpha = 150) {
    this.root = makeNode(name, parent);
    this.dim = roundRect('Dim', this.root, 8000, 8000, 0, hex('#0B132B', dimAlpha));
    this.root.active = false;
  }

  button(text: string, x: number, y: number, w: number, h: number, onTap: () => void, size = 34): UiButton {
    const node = makeNode('Button', this.root, w, h);
    node.setPosition(x, y);
    const bg = roundRect('Bg', node, w, h, h / 2, BTN_FILL, BTN_STROKE, 4);
    const bgSelected = roundRect('BgSel', node, w, h, h / 2, BTN_SEL_FILL, BTN_STROKE, 4);
    bgSelected.active = false;
    const l = label('Text', node, text, { size, color: BTN_TEXT });
    const b: UiButton = { node, label: l, w, h, onTap, selected: false, bg, bgSelected };
    this.buttons.push(b);
    return b;
  }

  text(text: string, x: number, y: number, size: number, color: Color = Color.WHITE): Label {
    const l = label('Text', this.root, text, { size, color, outline: hex('#0B132B'), outlineWidth: 5 });
    l.node.setPosition(x, y);
    return l;
  }

  setSelected(b: UiButton, v: boolean): void {
    b.selected = v;
    b.bg.active = !v;
    b.bgSelected.active = v;
  }

  show(v: boolean): void {
    this.root.active = v;
  }

  get visible(): boolean {
    return this.root.active;
  }

  /** Returns true when a button consumed the tap. x, y in canvas-centered coordinates. */
  tap(x: number, y: number): boolean {
    if (!this.root.active) return false;
    for (const b of this.buttons) {
      if (!b.node.active) continue;
      const p = b.node.position;
      if (Math.abs(x - p.x) <= b.w / 2 + 8 && Math.abs(y - p.y) <= b.h / 2 + 8) {
        b.onTap();
        return true;
      }
    }
    return false;
  }

  get dimNode(): Node {
    return this.dim;
  }
}
