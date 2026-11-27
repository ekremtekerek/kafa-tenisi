// Last pass: the far arm's root still rises at the right corner, plus specks.
// Erase pixels above the frame's middle top line in the right 30%, then drop
// tiny loose blobs.
//   node tools/art/glasses-corner.mjs <dir-with-1..N.png>
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { PNG } from 'pngjs';

const [dir] = process.argv.slice(2);
for (const f of readdirSync(dir).filter((x) => /^\d+\.png$/.test(x))) {
  const path = join(dir, f);
  const img = PNG.sync.read(readFileSync(path));
  const { width: W, height: H, data } = img;
  const A = (i) => data[i * 4 + 3] > 40;
  const top = [];
  for (let x = 0; x < W; x++) { let t = -1; for (let y = 0; y < H; y++) if (A(y * W + x)) { t = y; break; } top.push(t); }
  const xs = top.map((t, x) => (t >= 0 ? x : -1)).filter((x) => x >= 0);
  const x0 = xs[0], x1 = xs[xs.length - 1];
  const mids = [];
  for (let x = Math.round(x0 + (x1 - x0) * 0.45); x < x0 + (x1 - x0) * 0.68; x++) if (top[x] >= 0) mids.push(top[x]);
  mids.sort((a, b) => a - b);
  const line = mids[Math.floor(mids.length / 2)] - 3;
  for (let x = Math.round(x0 + (x1 - x0) * 0.7); x <= x1; x++) for (let y = 0; y < line; y++) data[(y * W + x) * 4 + 3] = 0;
  // Drop blobs under 60 px.
  const seen = new Uint8Array(W * H);
  for (let i = 0; i < W * H; i++) {
    if (seen[i] || !A(i)) continue;
    const q = [i]; seen[i] = 1;
    for (let h = 0; h < q.length; h++) {
      const j = q[h], x = j % W, y = (j / W) | 0;
      for (const k of [j - 1, j + 1, j - W, j + W]) {
        if (k < 0 || k >= W * H || seen[k] || !A(k) || Math.abs((k % W) - x) > 1) continue;
        seen[k] = 1; q.push(k);
      }
    }
    if (q.length < 60) for (const j of q) data[j * 4 + 3] = 0;
  }
  writeFileSync(path, PNG.sync.write(img));
  console.log(f, 'line', line);
}
