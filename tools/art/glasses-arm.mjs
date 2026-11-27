// The drawn temple arm of each (already mirrored) glasses piece points wherever
// the image model drew it - usually up into the hair. Cut it off, and record
// where it met the frame (hinge) and its colour, so the game draws the arm
// from the hinge to each character's ear.
//   node tools/art/glasses-arm.mjs <dir-with-1..N.png> <metaJson>
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { PNG } from 'pngjs';

const [dir, metaPath] = process.argv.slice(2);
const meta = JSON.parse(readFileSync(metaPath, 'utf8'));
for (const f of readdirSync(dir).filter((x) => /^\d+\.png$/.test(x))) {
  const n = f.replace('.png', '');
  const path = join(dir, f);
  const img = PNG.sync.read(readFileSync(path));
  const { width: W, height: H, data } = img;
  const al = (x, y) => data[(y * W + x) * 4 + 3];
  const colH = [];
  for (let x = 0; x < W; x++) {
    let t = -1, b = -1;
    for (let y = 0; y < H; y++) if (al(x, y) > 40) { if (t < 0) t = y; b = y; }
    colH.push(t < 0 ? 0 : b - t + 1);
  }
  const maxH = Math.max(...colH);
  let l = 0;
  while (l < W && colH[l] < maxH * 0.42) l++;
  let top = H, bot = 0;
  for (let x = l; x < W; x++) for (let y = 0; y < H; y++) if (al(x, y) > 40) { if (y < top) top = y; if (y > bot) bot = y; }
  // Hinge: where the arm leaves the frame (rows with alpha a few px left of the block).
  let hy = 0, hn = 0;
  const cx = Math.max(0, l - 4);
  for (let y = 0; y < H; y++) if (al(cx, y) > 120) { hy += y; hn++; }
  hy = hn ? hy / hn : top + (bot - top) * 0.25;
  // Arm colour: mid-luminance opaque pixels of the arm region.
  const px = [];
  for (let y = 0; y < H; y++) for (let x = 0; x < l; x++) {
    const i = (y * W + x) * 4;
    if (data[i + 3] > 200) px.push([data[i], data[i + 1], data[i + 2], data[i] * 0.3 + data[i + 1] * 0.59 + data[i + 2] * 0.11]);
  }
  px.sort((a, b) => a[3] - b[3]);
  const mid = px.slice(Math.floor(px.length * 0.45), Math.max(Math.floor(px.length * 0.45) + 1, Math.floor(px.length * 0.85)));
  const avg = (k) => Math.round(mid.reduce((s, p) => s + p[k], 0) / Math.max(1, mid.length));
  const color = px.length ? '#' + [0, 1, 2].map((k) => avg(k).toString(16).padStart(2, '0')).join('') : '#2A2A30';
  // Cut the arm (soft 3 px fade into the frame edge).
  for (let y = 0; y < H; y++) for (let x = 0; x < l + 2 && x < W; x++) {
    const i = (y * W + x) * 4 + 3;
    data[i] = x < l - 1 ? 0 : Math.round(data[i] * 0.5);
  }
  writeFileSync(path, PNG.sync.write(img));
  meta[n] = { ...meta[n], hx: +(l / W).toFixed(4), hy: +(hy / H).toFixed(4), arm: color };
}
writeFileSync(metaPath, JSON.stringify(meta, null, 2) + '\n');
console.log(JSON.stringify(meta));
