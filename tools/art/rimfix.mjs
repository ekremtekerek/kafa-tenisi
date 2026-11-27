// The character art has a pale-cyan "sticker" rim drawn just inside the outer
// dark outline (hair, collar, shoe), which made the figure look like pasted
// pieces. Pixels of that rim colour near the silhouette edge are painted with
// the outline colour, so the figure reads as one drawing.
//   node tools/art/rimfix.mjs <png...>   (not for mateo: his kit is that colour)
import { readFileSync, writeFileSync } from 'node:fs';
import { PNG } from 'pngjs';

const REACH = 11; // px from transparency
const OUTLINE = [38, 4, 6];

function hsv(r, g, b) {
  r /= 255; g /= 255; b /= 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
  let h = 0;
  if (d) h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [(h * 60 + 360) % 360, mx ? d / mx : 0, mx];
}

for (const path of process.argv.slice(2)) {
  const img = PNG.sync.read(readFileSync(path));
  const { width: W, height: H, data } = img;
  // Distance (in px, 4-neighbour BFS) to the nearest transparent pixel.
  const dist = new Int16Array(W * H).fill(-1);
  const q = [];
  for (let i = 0; i < W * H; i++) if (data[i * 4 + 3] < 20) { dist[i] = 0; q.push(i); }
  for (let h = 0; h < q.length; h++) {
    const i = q[h];
    if (dist[i] >= REACH) continue;
    const x = i % W, y = (i / W) | 0;
    for (const [nx, ny] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]) {
      if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
      const j = ny * W + nx;
      if (dist[j] === -1) { dist[j] = dist[i] + 1; q.push(j); }
    }
  }
  // Eye whites sit next to skin; the rim never does.
  const isSkin = (j) => {
    const [h, s, v] = hsv(data[j * 4], data[j * 4 + 1], data[j * 4 + 2]);
    return data[j * 4 + 3] > 200 && h >= 4 && h <= 40 && s >= 0.15 && s <= 0.7 && v > 0.35;
  };
  const nearSkin = (i) => {
    const x = i % W, y = (i / W) | 0;
    for (let dy = -5; dy <= 5; dy++) for (let dx = -5; dx <= 5; dx++) {
      const nx = x + dx, ny = y + dy;
      if (nx >= 0 && ny >= 0 && nx < W && ny < H && isSkin(ny * W + nx)) return true;
    }
    return false;
  };
  let n = 0;
  for (let i = 0; i < W * H; i++) {
    if (dist[i] < 1) continue;
    const [h, s, v] = hsv(data[i * 4], data[i * 4 + 1], data[i * 4 + 2]);
    if (h >= 178 && h <= 210 && s >= 0.18 && s <= 0.58 && v >= 0.42 && !nearSkin(i)) {
      data[i * 4] = OUTLINE[0]; data[i * 4 + 1] = OUTLINE[1]; data[i * 4 + 2] = OUTLINE[2];
      n++;
    }
  }
  writeFileSync(path, PNG.sync.write(img));
  console.log(path.split('/').slice(-2).join('/'), 'rim px', n);
}
