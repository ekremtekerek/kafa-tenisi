import { AudioClip, AudioSource, Node, resources, sys } from 'cc';

/**
 * Sound: one-shot effects, a lobby music loop and the stadium ambience loop,
 * plus haptics. Clips live in resources/audio (tools/audio/audio-gen.mjs).
 * Everything is optional: a missing clip or a muted setting is silent.
 */
export type Sfx =
  | 'hit'
  | 'smash'
  | 'head'
  | 'bounce'
  | 'net'
  | 'jump'
  | 'click'
  | 'reward'
  | 'pack'
  | 'card'
  | 'power'
  | 'freeze'
  | 'fire'
  | 'beep'
  | 'go'
  | 'win'
  | 'lose'
  | 'levelup'
  | 'cheer'
  | 'ooh';

const SFX: Sfx[] = ['hit', 'smash', 'head', 'bounce', 'net', 'jump', 'click', 'reward', 'pack', 'card', 'power', 'freeze', 'fire', 'beep', 'go', 'win', 'lose', 'levelup', 'cheer', 'ooh'];
/** The same effect is not restarted within this many ms (avoids machine-gun stacking). */
const MIN_GAP_MS = 60;

export interface SoundSettings {
  sfx: boolean;
  music: boolean;
  vibration: boolean;
}

/** Set once at boot by GameRoot. */
export let sound: Audio | null = null;
export function setSound(a: Audio): void {
  sound = a;
}

export class Audio {
  private readonly fx: AudioSource;
  private readonly music: AudioSource;
  private readonly ambience: AudioSource;
  private readonly clips = new Map<string, AudioClip>();
  private readonly last = new Map<string, number>();
  private loop: 'lobby' | 'crowd' | null = null;
  settings: SoundSettings = { sfx: true, music: true, vibration: true };

  constructor(parent: Node) {
    const n = new Node('Audio');
    parent.addChild(n);
    this.fx = n.addComponent(AudioSource);
    this.music = new Node('Music').addComponent(AudioSource);
    n.addChild(this.music.node);
    this.ambience = new Node('Ambience').addComponent(AudioSource);
    n.addChild(this.ambience.node);
    this.music.loop = true;
    this.ambience.loop = true;
  }

  /** Loads every clip (missing ones are skipped). */
  load(): Promise<void> {
    const names: string[] = [...SFX, 'lobby', 'crowd'];
    return Promise.all(
      names.map(
        (n) =>
          new Promise<void>((resolve) =>
            resources.load(`audio/${n}`, AudioClip, (err, clip) => {
              if (!err && clip) this.clips.set(n, clip);
              resolve();
            }),
          ),
      ),
    ).then(() => undefined);
  }

  play(name: Sfx, volume = 1): void {
    if (!this.settings.sfx) return;
    const clip = this.clips.get(name);
    if (!clip) return;
    const now = Date.now();
    if (now - (this.last.get(name) ?? 0) < MIN_GAP_MS) return;
    this.last.set(name, now);
    this.fx.playOneShot(clip, volume);
  }

  /** Background loop: lobby music, stadium crowd during matches, or silence. */
  setLoop(which: 'lobby' | 'crowd' | null): void {
    if (which === this.loop) return;
    this.loop = which;
    this.refreshLoops();
  }

  refreshLoops(): void {
    const lobby = this.loop === 'lobby' && this.settings.music;
    const crowd = this.loop === 'crowd' && this.settings.sfx;
    this.startOrStop(this.music, lobby ? this.clips.get('lobby') : undefined, 0.5);
    this.startOrStop(this.ambience, crowd ? this.clips.get('crowd') : undefined, 0.35);
  }

  private startOrStop(src: AudioSource, clip: AudioClip | undefined, volume: number): void {
    if (!clip) {
      if (src.playing) src.stop();
      return;
    }
    if (src.clip !== clip) src.clip = clip;
    src.volume = volume;
    if (!src.playing) src.play();
  }

  /** Short vibration (seconds). Native only; respects the setting. */
  vibrate(seconds: number): void {
    if (!this.settings.vibration || !sys.isNative) return;
    const dev = (globalThis as { jsb?: { Device?: { vibrate?: (s: number) => void } } }).jsb?.Device;
    dev?.vibrate?.(seconds);
  }
}
