import { Label, Node } from 'cc';
import { t } from '../../i18n/i18n';
import { type IconName, hex, icon, makeNode, setShown } from '../draw';
import { type Audio, sound } from '../audio';
import { saveProfile } from '../profile';
import { Popup, type PopupHost } from './DailyPopups';
import { Tones, caption, textButton } from './kit';
import type { UiButton } from './widgets';

type Key = 'sfx' | 'music' | 'vibration';
const ROWS: { key: Key; icon: IconName; label: string }[] = [
  { key: 'sfx', icon: 'video', label: 'settings.sfx' },
  { key: 'music', icon: 'chat', label: 'settings.music' },
  { key: 'vibration', icon: 'energy', label: 'settings.vibration' },
];

/** Sound / music / vibration toggles (saved in the profile) and the app version. */
export class SettingsPopup extends Popup {
  private readonly toggles: { key: Key; on: UiButton; off: UiButton }[] = [];

  constructor(parent: Node, host: PopupHost, private readonly version: string, onTutorial?: () => void, onAccount?: () => void) {
    super('Settings', parent, t('settings.title'), 900, 600, host);
    ROWS.forEach((r, i) => {
      const y = 150 - i * 120;
      const row = makeNode('Row_' + r.key, this.body);
      row.setPosition(0, y);
      icon(r.icon, row, 80).setPosition(-320, 0);
      const l = caption(row, t(r.label), 36, 360, hex('#2E3A52'));
      l.enableShadow = false;
      l.outlineWidth = 0;
      l.horizontalAlign = Label.HorizontalAlign.LEFT;
      l.node.setPosition(-80, 0);
      // Lime when on, slate when off: the colour alone tells the state.
      const on = textButton(this.group, row, t('settings.on'), 220, 76, Tones.lime, () => this.flip(r.key));
      const off = textButton(this.group, row, t('settings.off'), 220, 76, Tones.slate, () => this.flip(r.key));
      on.node.setPosition(260, 0);
      off.node.setPosition(260, 0);
      this.toggles.push({ key: r.key, on, off });
    });
    if (onTutorial) {
      // Replay the coach's training match.
      const tb = textButton(this.group, this.body, t('settings.tutorial'), 390, 70, Tones.amber, () => {
        this.hide();
        onTutorial();
      });
      tb.node.setPosition(onAccount ? -205 : 0, -170);
    }
    if (onAccount) {
      // Account & backup (transfer code for a new phone).
      const ab = textButton(this.group, this.body, t('account.title'), 390, 70, Tones.lime, () => {
        this.hide();
        onAccount();
      });
      ab.node.setPosition(onTutorial ? 205 : 0, -170);
    }
    const v = caption(this.body, `v${this.version}`, 24, 400, hex('#5A6478'));
    v.enableShadow = false;
    v.outlineWidth = 0;
    v.node.setPosition(0, -235);
  }

  private audio(): Audio | null {
    return sound;
  }

  private flip(key: Key): void {
    const a = this.audio();
    if (!a) return;
    a.settings = { ...a.settings, [key]: !a.settings[key] };
    const p = this.host.profile();
    p.sound = { ...a.settings };
    saveProfile(p);
    a.refreshLoops();
    if (key === 'vibration' && a.settings.vibration) a.vibrate(0.08);
    this.refresh();
  }

  refresh(): void {
    const s = this.audio()?.settings;
    for (const tg of this.toggles) {
      const on = s ? s[tg.key] : true;
      setShown(tg.on.node, on);
      setShown(tg.off.node, !on);
      tg.off.label.color = hex('#9AA0AA');
    }
  }
}
