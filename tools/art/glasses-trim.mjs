// After glasses-arm.mjs: the root of the old temple arm (and the far temple
// stub) still rise above the frame. Erase anything above the frame's usual
// top line, so only the front of the glasses remains.
//   node tools/art/glasses-trim.mjs <dir-with-1..N.png>
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { PNG } from 'pngjs';

const [dir] = process.argv.slice(2);
for (const f of readdirSync(dir).filter((x) => /^\d+\.png$/.test(x))) {
  const path = join(dir, f);
  const img = PNG.sync.read(readFileSync(path));
  const { width: W, height: H, data } = img;
  const tops = [];
  for (let x = 0; x < W; x++) {
    let t = -1;
    for (let y = 0; y < H; y++) if (data[(y * W + x) * 4 + 3] > 40) { t = y; break; }
    if (t >= 0) tops.push([x, t]);
  }
  if (!tops.length) continue;
  const xs = tops.map((p) => p[0]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs);
  // Usual top: median over the middle 60% of the width.
  const mid = tops.filter(([x]) => x > x0 + (x1 - x0) * 0.2 && x < x0 + (x1 - x0) * 0.8).map((p) => p[1]).sort((a, b) => a - b);
  const line = mid[Math.floor(mid.length * 0.5)] - Math.round(H * 0.012);
  let n = 0;
  for (let y = 0; y < line; y++) for (let x = 0; x < W; x++) {
    const i = (y * W + x) * 4 + 3;
    if (data[i]) { data[i] = 0; n++; }
  }
  // soften the cut row
  for (let x = 0; x < W; x++) { const i = (line * W + x) * 4 + 3; data[i] = Math.round(data[i] * 0.5); }
  writeFileSync(path, PNG.sync.write(img));
  console.log(f, 'line', line, 'erased', n);
}
