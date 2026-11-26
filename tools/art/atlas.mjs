// Packs several sprites into ONE atlas texture (one draw call for all of them).
//   node --use-system-ca tools/art/atlas.mjs <dest-without-ext> <cell px> <cols> <img1> [img2 ...]
// Each image: background removed (unless --keep-bg), trimmed, bottom-aligned,
// scaled into a square cell. Cell index = argument order, row-major.
import { readFileSync, writeFileSync, mkdirSync, unlinkSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { PNG } from 'pngjs';
import { removeBackground, trimSquare } from './ingest.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const FFMPEG = process.env.FFMPEG ?? 'D:/Tools/ffmpeg/ffmpeg.exe';

const args = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const keepBg = process.argv.includes('--keep-bg');
const [dest, cellArg, colsArg, ...images] = args;
const cell = Number(cellArg);
const cols = Number(colsArg);
if (!dest || !cell || !cols || images.length === 0) {
  console.error('usage: atlas.mjs <dest> <cell> <cols> <img...>');
  process.exit(2);
}

const rows = Math.ceil(images.length / cols);
const atlas = new PNG({ width: cell * cols, height: cell * rows });
atlas.data.fill(0);

// fal allows 10 concurrent requests per key: stay well below it.
const cuts = new Array(images.length);
let next = 0;
await Promise.all(
  Array.from({ length: 4 }, async () => {
    while (next < images.length) {
      const i = next++;
      cuts[i] = keepBg ? readFileSync(images[i]) : await removeBackground(images[i]);
    }
  }),
);
cuts.forEach((buf, i) => {
  const tmpIn = join(ROOT, `.atlas-${i}.png`);
  const tmpOut = join(ROOT, `.atlas-${i}-s.png`);
  writeFileSync(tmpIn, trimSquare(buf, 0.02, true));
  execFileSync(FFMPEG, ['-v', 'error', '-y', '-i', tmpIn, '-vf', `scale=${cell}:${cell}:flags=lanczos`, tmpOut]);
  const img = PNG.sync.read(readFileSync(tmpOut));
  unlinkSync(tmpIn);
  unlinkSync(tmpOut);
  const ox = (i % cols) * cell;
  const oy = Math.floor(i / cols) * cell;
  for (let y = 0; y < cell; y++) img.data.copy(atlas.data, ((oy + y) * atlas.width + ox) * 4, y * cell * 4, (y + 1) * cell * 4);
});

const out = join(ROOT, 'client', 'assets', 'resources', `${dest}.png`);
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, PNG.sync.write(atlas));
console.log(`${out} (${cols}x${rows} cells of ${cell}px)`);
