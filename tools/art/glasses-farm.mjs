// The far temple arm is drawn as a thin bar above the frame (it should be
// hidden behind the head). Per column, keep only the longest opaque run (the
// frame + lens) and the runs touching it; erase loose runs above it.
//   node tools/art/glasses-farm.mjs <dir-with-1..N.png>
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { PNG } from 'pngjs';

const [dir] = process.argv.slice(2);
for (const f of readdirSync(dir).filter((x) => /^\d+\.png$/.test(x))) {
  const path = join(dir, f);
  const img = PNG.sync.read(readFileSync(path));
  const { width: W, height: H, data } = img;
  const A = (x, y) => data[(y * W + x) * 4 + 3] > 60;
  let n = 0;
  for (let x = 0; x < W; x++) {
    const runs = [];
    let s = -1;
    for (let y = 0; y <= H; y++) {
      const on = y < H && A(x, y);
      if (on && s < 0) s = y;
      if (!on && s >= 0) { runs.push([s, y - 1]); s = -1; }
    }
    if (runs.length < 2) continue;
    const main = runs.reduce((a, b) => (b[1] - b[0] > a[1] - a[0] ? b : a));
    for (const r of runs) {
      if (r === main || r[0] > main[0]) continue; // only loose runs ABOVE the frame
      for (let y = Math.max(0, r[0] - 2); y <= r[1] + 1 && y < main[0]; y++) { data[(y * W + x) * 4 + 3] = 0; n++; }
    }
  }
  writeFileSync(path, PNG.sync.write(img));
  console.log(f, 'erased', n);
}
