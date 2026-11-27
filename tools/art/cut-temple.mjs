// Glasses face right on our characters, so the temple arm sticking out to the
// right would sit in front of the face. Cuts the thin part on the right side
// (columns much thinner than the lenses), then re-centres the sprite so the
// LENS block is centred (anchor = sprite centre).
//   node tools/art/cut-temple.mjs <png...>
import { readFileSync, writeFileSync } from 'node:fs';
import { PNG } from 'pngjs';

for (const path of process.argv.slice(2)) {
  const img = PNG.sync.read(readFileSync(path));
  const { width: W, height: H, data } = img;
  const a = (x, y) => data[(y * W + x) * 4 + 3] > 40;
  const colH = [];
  for (let x = 0; x < W; x++) {
    let top = -1;
    let bot = -1;
    for (let y = 0; y < H; y++) if (a(x, y)) { if (top < 0) top = y; bot = y; }
    colH.push(top < 0 ? 0 : bot - top + 1);
  }
  const maxH = Math.max(...colH);
  // From the right, drop columns thinner than 42% of the lens height.
  let cut = W - 1;
  while (cut > W / 2 && colH[cut] < maxH * 0.42) cut--;
  let left = 0;
  while (left < W && colH[left] === 0) left++;
  // Lens block bbox.
  let top = H;
  let bot = 0;
  for (let x = left; x <= cut; x++) for (let y = 0; y < H; y++) if (a(x, y)) { if (y < top) top = y; if (y > bot) bot = y; }
  const w = cut - left + 1;
  const h = bot - top + 1;
  const side = Math.max(w, h);
  const out = new PNG({ width: side, height: side });
  out.data.fill(0);
  const ox = Math.floor((side - w) / 2);
  const oy = Math.floor((side - h) / 2);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const s = ((top + y) * W + left + x) * 4;
    const d = ((oy + y) * side + ox + x) * 4;
    data.copy(out.data, d, s, s + 4);
  }
  writeFileSync(path, PNG.sync.write(out));
  console.log(path, `cut at ${cut}/${W}, lens ${w}x${h}`);
}
