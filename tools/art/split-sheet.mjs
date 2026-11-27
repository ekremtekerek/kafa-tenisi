// Splits a generated sprite sheet into separate sprites: one background
// removal for the whole sheet (cheap), then connected components of the alpha
// mask, sorted row by row. Each piece is trimmed, padded to a square and saved
// as client/assets/resources/<destDir>/<n>.png (n = 1..).
//   node --use-system-ca tools/art/split-sheet.mjs <sheet.png> <destDir> [size=256] [minArea=0.004]
import { readFileSync, writeFileSync, mkdirSync, unlinkSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { PNG } from 'pngjs';
import { removeBackground, trimSquare } from './ingest.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const FFMPEG = process.env.FFMPEG ?? 'D:/Tools/ffmpeg/ffmpeg.exe';
const [sheet, destDir, sizeArg, minArg] = process.argv.slice(2);
const size = Number(sizeArg ?? 256);
const minArea = Number(minArg ?? 0.004);

const cut = PNG.sync.read(await removeBackground(sheet));
const { width: W, height: H, data } = cut;
const solid = (i) => data[i * 4 + 3] > 24;

// Components with an 8-px dilation so a piece's detached bits stay together.
const label = new Int32Array(W * H).fill(-1);
const boxes = [];
const R = 8;
for (let start = 0; start < W * H; start++) {
  if (!solid(start) || label[start] >= 0) continue;
  const id = boxes.length;
  const box = { minX: W, minY: H, maxX: -1, maxY: -1, n: 0 };
  const stack = [start];
  label[start] = id;
  while (stack.length) {
    const p = stack.pop();
    const x = p % W;
    const y = (p - x) / W;
    box.n++;
    if (x < box.minX) box.minX = x;
    if (y < box.minY) box.minY = y;
    if (x > box.maxX) box.maxX = x;
    if (y > box.maxY) box.maxY = y;
    for (let dy = -R; dy <= R; dy += 2) {
      for (let dx = -R; dx <= R; dx += 2) {
        const nx = x + dx;
        const ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
        const q = ny * W + nx;
        if (label[q] < 0 && solid(q)) {
          label[q] = id;
          stack.push(q);
        }
      }
    }
  }
  boxes.push(box);
}

// Pixels skipped by the strided fill start their own components inside the
// same item: merge every pair of overlapping boxes until stable.
const merged = boxes.map((b) => ({ ...b }));
for (let changed = true; changed; ) {
  changed = false;
  for (let i = 0; i < merged.length && !changed; i++) {
    for (let j = i + 1; j < merged.length; j++) {
      const a = merged[i];
      const b = merged[j];
      if (a.minX <= b.maxX + R && b.minX <= a.maxX + R && a.minY <= b.maxY + R && b.minY <= a.maxY + R) {
        a.minX = Math.min(a.minX, b.minX);
        a.minY = Math.min(a.minY, b.minY);
        a.maxX = Math.max(a.maxX, b.maxX);
        a.maxY = Math.max(a.maxY, b.maxY);
        a.n += b.n;
        merged.splice(j, 1);
        changed = true;
        break;
      }
    }
  }
}
const pieces = merged.filter((b) => b.n > W * H * minArea);
// Rows: group by vertical centre, then left to right.
pieces.sort((a, b) => (a.minY + a.maxY) / 2 - (b.minY + b.maxY) / 2);
const rows = [];
for (const p of pieces) {
  const cy = (p.minY + p.maxY) / 2;
  const row = rows.find((r) => Math.abs(r.cy - cy) < H * 0.08);
  if (row) row.items.push(p);
  else rows.push({ cy, items: [p] });
}
const ordered = rows.flatMap((r) => r.items.sort((a, b) => a.minX - b.minX));

mkdirSync(join(ROOT, 'client', 'assets', 'resources', destDir), { recursive: true });
ordered.forEach((b, i) => {
  const w = b.maxX - b.minX + 1;
  const h = b.maxY - b.minY + 1;
  const piece = new PNG({ width: w, height: h });
  for (let y = 0; y < h; y++) data.copy(piece.data, y * w * 4, ((b.minY + y) * W + b.minX) * 4, ((b.minY + y) * W + b.maxX + 1) * 4);
  const tmpIn = join(ROOT, `.piece-${i}.png`);
  const out = join(ROOT, 'client', 'assets', 'resources', destDir, `${i + 1}.png`);
  writeFileSync(tmpIn, trimSquare(PNG.sync.write(piece), 0.02));
  execFileSync(FFMPEG, ['-v', 'error', '-y', '-i', tmpIn, '-vf', `scale=${size}:${size}:flags=lanczos`, out]);
  unlinkSync(tmpIn);
  console.log(`${destDir}/${i + 1}.png  ${w}x${h}`);
});
