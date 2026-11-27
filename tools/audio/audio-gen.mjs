// Generates the game's sound effects and music with fal.ai (ElevenLabs SFX v2
// and ElevenLabs Music), then normalises and trims them with ffmpeg into
// client/assets/resources/audio/<name>.mp3.
//   node --use-system-ca tools/audio/audio-gen.mjs [name ...] [--force]
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { run } from '../art/fal.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const OUT = join(ROOT, 'client', 'assets', 'resources', 'audio');
const RAW = 'D:/Temp/audio';
const FFMPEG = process.env.FFMPEG ?? 'D:/Tools/ffmpeg/ffmpeg.exe';

/** name -> [prompt, seconds]; all original, no copyrighted material. */
export const SFX = {
  hit: ['a crisp tennis racket hitting a tennis ball, one sharp pock, close up, no echo', 0.6],
  smash: ['a powerful tennis smash, fast whoosh then a loud hard thwack, punchy', 0.8],
  head: ['a cartoon rubbery bonk of a tennis ball bouncing off a head, playful', 0.6],
  bounce: ['a tennis ball bouncing once on a hard court, short', 0.5],
  net: ['a tennis ball hitting a tennis net, soft rustle and thud', 0.6],
  jump: ['a quick light cartoon jump whoosh', 0.5],
  click: ['a soft satisfying cartoon UI button click pop', 0.5],
  reward: ['cheerful coins jingling reward chime for a mobile game', 1.0],
  pack: ['a magical card pack tearing open with a sparkly burst', 1.2],
  card: ['a card flipping over with a soft magical sparkle', 0.6],
  power: ['a magical power-up activation whoosh with a rising shimmer', 0.9],
  freeze: ['ice freezing instantly with a crystal crackle, magical', 0.8],
  fire: ['a fireball whoosh with a short flame roar', 0.8],
  beep: ['a short clean game countdown beep', 0.5],
  go: ['a short punchy sports game start horn', 0.7],
  win: ['a short cheerful victory fanfare jingle for a cartoon sports game, brass and bells', 2.5],
  lose: ['a short playful defeat jingle for a cartoon game, descending notes, not too sad', 2.0],
  levelup: ['a bright level up sparkle fanfare, short', 1.5],
  cheer: ['a stadium crowd cheering and applauding after a great point, short burst', 2.5],
  ooh: ['a stadium crowd reacting with a disappointed oooh', 1.5],
  crowd: ['tennis stadium crowd ambience, steady murmur with light occasional claps, seamless loop', 20],
};

export const MUSIC = {
  lobby: ['upbeat cheerful cartoon sports game menu music, funky bass, hand claps, bright plucky synths and marimba, catchy and light, instrumental, no vocals, seamless loop, 112 bpm', 45],
};

function encode(raw, out, music) {
  // Normalise loudness; sfx mono 96k, music stereo 128k; trim leading silence for sfx.
  const af = music ? 'loudnorm=I=-18:TP=-2:LRA=11' : 'silenceremove=start_periods=1:start_threshold=-50dB,loudnorm=I=-16:TP=-1.5:LRA=11';
  execFileSync(FFMPEG, ['-v', 'error', '-y', '-i', raw, '-af', af, '-ac', music ? '2' : '1', '-ar', '44100', '-b:a', music ? '128k' : '96k', out]);
}

async function save(url, path) {
  writeFileSync(path, Buffer.from(await (await fetch(url)).arrayBuffer()));
}

const force = process.argv.includes('--force');
const wanted = process.argv.slice(2).filter((a) => !a.startsWith('--'));
mkdirSync(OUT, { recursive: true });
mkdirSync(RAW, { recursive: true });
const jobs = [
  ...Object.entries(SFX).map(([n, [text, s]]) => ({ n, music: false, model: 'fal-ai/elevenlabs/sound-effects/v2', input: { text, duration_seconds: s, prompt_influence: 0.5 } })),
  ...Object.entries(MUSIC).map(([n, [prompt, s]]) => ({ n, music: true, model: 'fal-ai/elevenlabs/music', input: { prompt, music_length_ms: s * 1000, force_instrumental: true } })),
].filter((j) => (wanted.length ? wanted.includes(j.n) : true));

let next = 0;
await Promise.all(
  Array.from({ length: 4 }, async () => {
    while (next < jobs.length) {
      const j = jobs[next++];
      const out = join(OUT, `${j.n}.mp3`);
      if (!force && !wanted.length && existsSync(out)) continue;
      try {
        const r = await run(j.model, j.input);
        const url = r.audio?.url ?? r.audio_file?.url;
        const raw = `${RAW}/${j.n}.raw.mp3`;
        await save(url, raw);
        encode(raw, out, j.music);
        console.log('ok', j.n);
      } catch (e) {
        console.error('FAIL', j.n, String(e).slice(0, 200));
      }
    }
  }),
);
