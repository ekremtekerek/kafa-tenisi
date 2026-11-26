// Measures the head (top 25% band of the figure) in a square, bottom-aligned
// figure PNG: returns band width/centre and the figure top, all as fractions
// of the image side. Used to make the kick pose keep the idle head size.
import { readFileSync } from 'node:fs';
import { PNG } from 'pngjs';

export function measureHead(path) {
  const img = PNG.sync.read(readFileSync(path));
  const { width: W, height: H, data } = img;
  const a = (x, y) => data[(y * W + x) * 4 + 3] > 40;
  let top = -1;
  let bottom = -1;
  for (let y = 0; y < H && top < 0; y++) for (let x = 0; x < W; x++) if (a(x, y)) { top = y; break; }
  for (let y = H - 1; y >= 0 && bottom < 0; y--) for (let x = 0; x < W; x++) if (a(x, y)) { bottom = y; break; }
  const band = Math.round((bottom - top) * 0.25);
  let minX = W, maxX = -1;
  for (let y = top; y < top + band; y++) for (let x = 0; x < W; x++) if (a(x, y)) { if (x < minX) minX = x; if (x > maxX) maxX = x; }
  return { side: W, headW: (maxX - minX) / W, headCx: (minX + maxX) / 2 / W, top: top / H };
}

if (import.meta.url === `file:///${process.argv[1].replace(/\\/g, '/')}`) {
  for (const p of process.argv.slice(2)) console.log(p, JSON.stringify(measureHead(p)));
}
