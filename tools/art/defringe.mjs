// Removes the light halo that background removal leaves around a figure
// (a 1-3 px rim of near-white / pale-blue pixels outside the dark outline),
// which made parts look like separate stickers. Only light, low-saturation
// pixels touching transparency are cleared, a few passes deep.
//   node tools/art/defringe.mjs <png...>
import { readFileSync, writeFileSync } from 'node:fs';
import { PNG } from 'pngjs';

function hsv(r, g, b) {
  r /= 255; g /= 255; b /= 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
  return [mx ? (mx - mn) / mx : 0, mx];
}

for (const path of process.argv.slice(2)) {
  const img = PNG.sync.read(readFileSync(path));
  const { width: W, height: H, data } = img;
  let cleared = 0;
  for (let pass = 0; pass < 3; pass++) {
    const kill = [];
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const i = y * W + x;
        const a = data[i * 4 + 3];
        if (a === 0) continue;
        // Touches transparency?
        let edge = false;
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const nx = x + dx, ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= W || ny >= H || data[(ny * W + nx) * 4 + 3] < 20) { edge = true; break; }
        }
        if (!edge) continue;
        const [s, v] = hsv(data[i * 4], data[i * 4 + 1], data[i * 4 + 2]);
        if ((v > 0.72 && s < 0.38) || a < 120) kill.push(i);
      }
    }
    for (const i of kill) data[i * 4 + 3] = 0;
    cleared += kill.length;
  }
  writeFileSync(path, PNG.sync.write(img));
  console.log(path.split('/').slice(-2).join('/'), 'cleared', cleared);
}
