// Offline preview of glasses on every character with the game's maths
// (character.ts setGlasses): lens centre on EYES, arm from hinge to EARS.
//   node tools/art/glasses-preview.mjs <n> <out.png>
import { readFileSync, writeFileSync } from 'node:fs';
import { PNG } from 'pngjs';

const [n, out] = process.argv.slice(2);
const src = readFileSync('client/assets/scripts/game/character.ts', 'utf8');
const table = (name) => Object.fromEntries([...src.split(`const ${name}`)[1].split('};')[0].matchAll(/(\w+): \[([\d.]+), ([\d.]+)\]/g)].map((m) => [m[1], [+m[2], +m[3]]]));
const EYES = table('EYES');
const EARS = table('EARS');
const meta = JSON.parse(readFileSync('client/assets/resources/acc/glasses/meta.json', 'utf8'))[n];
const gl = PNG.sync.read(readFileSync(`client/assets/resources/acc/glasses/${n}.png`));
const S = 512;
const side = gl.width * (196 / 256 / 512) * S;
const ids = Object.keys(EYES);
const outImg = new PNG({ width: S * ids.length, height: S });
const blend = (img, x, y, r, g, b, a) => {
  if (x < 0 || y < 0 || x >= img.width || y >= img.height || a <= 0) return;
  const i = (y * img.width + x) * 4;
  const k = a / 255;
  img.data[i] = img.data[i] * (1 - k) + r * k;
  img.data[i + 1] = img.data[i + 1] * (1 - k) + g * k;
  img.data[i + 2] = img.data[i + 2] * (1 - k) + b * k;
  img.data[i + 3] = 255;
};
const hexc = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
ids.forEach((id, c) => {
  const fig = PNG.sync.read(readFileSync(`client/assets/resources/chars/${id}/idle.png`));
  const ox = c * S;
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) blend(outImg, ox + x, y, 42, 62, 102, 255);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const i = (y * fig.width + x) * 4;
    blend(outImg, ox + x, y, fig.data[i], fig.data[i + 1], fig.data[i + 2], fig.data[i + 3]);
  }
  const ex = EYES[id][0] * S, ey = EYES[id][1] * S;
  const gx0 = ex - meta.ax * side, gy0 = ey - meta.ay * side;
  // arm
  const [ax, ay] = [gx0 + meta.hx * side, gy0 + meta.hy * side];
  const [bx, by] = [EARS[id][0] * S, EARS[id][1] * S];
  const line = (w, col) => {
    for (let y = Math.floor(Math.min(ay, by) - w); y <= Math.max(ay, by) + w; y++) for (let x = Math.floor(Math.min(ax, bx) - w); x <= Math.max(ax, bx) + w; x++) {
      const dx = bx - ax, dy = by - ay, t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)));
      if (Math.hypot(x - ax - t * dx, y - ay - t * dy) <= w / 2) blend(outImg, ox + x, y, ...col, 255);
    }
  };
  line(S * 0.025, [30, 10, 10]);
  line(S * 0.016, hexc(meta.arm));
  // shadow + glasses (nearest sampling)
  for (const [dx, dy, shadow] of [[2, 6, true], [0, 0, false]]) {
    for (let y = 0; y < side; y++) for (let x = 0; x < side; x++) {
      const sx = Math.floor((x / side) * gl.width), sy = Math.floor((y / side) * gl.height);
      const i = (sy * gl.width + sx) * 4;
      const a = gl.data[i + 3];
      if (shadow) blend(outImg, ox + Math.round(gx0 + x + dx), Math.round(gy0 + y + dy), 40, 16, 8, a * 0.37);
      else blend(outImg, ox + Math.round(gx0 + x), Math.round(gy0 + y), gl.data[i], gl.data[i + 1], gl.data[i + 2], a);
    }
  }
});
writeFileSync(out, PNG.sync.write(outImg));
