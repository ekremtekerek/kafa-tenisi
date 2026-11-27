// The generated glasses face LEFT (big lens + temples on the right); our
// characters face RIGHT. Mirror each piece so the temple arm runs back to the
// ear, keep it, and record where the LENS block centre sits in the sprite
// (anchor), so the lenses — not the arm — land on the eyes.
//   node tools/art/glasses-fix.mjs <dir-with-1..N.png> <outJson>
// Then glasses-arm.mjs (cut the drawn arm, record hinge), glasses-trim.mjs,
// glasses-farm.mjs and glasses-corner.mjs (remove the far arm).
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { PNG } from 'pngjs';

const [dir, outJson] = process.argv.slice(2);
const meta = {};
for (const f of readdirSync(dir).filter((x) => /^\d+\.png$/.test(x))) {
  const path = join(dir, f);
  const src = PNG.sync.read(readFileSync(path));
  const { width: W, height: H } = src;
  const img = new PNG({ width: W, height: H });
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) src.data.copy(img.data, (y * W + (W - 1 - x)) * 4, (y * W + x) * 4, (y * W + x) * 4 + 4);
  const a = (x, y) => img.data[(y * W + x) * 4 + 3] > 40;
  const colH = [];
  for (let x = 0; x < W; x++) {
    let t = -1, b = -1;
    for (let y = 0; y < H; y++) if (a(x, y)) { if (t < 0) t = y; b = y; }
    colH.push(t < 0 ? 0 : b - t + 1);
  }
  const maxH = Math.max(...colH);
  // Lens block: columns at least 42% as tall as the lenses (arms are thin).
  let l = 0;
  while (l < W && colH[l] < maxH * 0.42) l++;
  let r = W - 1;
  while (r > l && colH[r] < maxH * 0.42) r--;
  let top = H, bot = 0;
  for (let x = l; x <= r; x++) for (let y = 0; y < H; y++) if (a(x, y)) { if (y < top) top = y; if (y > bot) bot = y; }
  writeFileSync(path, PNG.sync.write(img));
  const n = Number(f.replace('.png', ''));
  meta[n] = { ax: +(((l + r) / 2) / W).toFixed(4), ay: +(((top + bot) / 2) / H).toFixed(4), lens: +((r - l + 1) / W).toFixed(4) };
}
writeFileSync(outJson, JSON.stringify(meta, null, 2) + '\n');
console.log(JSON.stringify(meta));
