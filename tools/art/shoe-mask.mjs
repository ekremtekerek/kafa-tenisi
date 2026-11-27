// Shoe region of a character figure, found without AI: start from the largest
// white area (the sole) and flood through non-outline pixels; the face and hair
// sit behind dark outlines and are never reached. Writes:
//   <out>.png = the region's pixels as greyscale (alpha kept) for tinting at runtime
//   node tools/art/shoe-mask.mjs <in.png> <out.png> [preview.png hue]
import { readFileSync, writeFileSync } from 'node:fs';
import { PNG } from 'pngjs';

function hsv(r, g, b) {
  r /= 255; g /= 255; b /= 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
  let h = 0;
  if (d) { if (mx === r) h = ((g - b) / d) % 6; else if (mx === g) h = (b - r) / d + 2; else h = (r - g) / d + 4; h *= 60; if (h < 0) h += 360; }
  return [h, mx ? d / mx : 0, mx];
}

/**
 * Hand-measured fixes where the automatic region fails (normalised coords):
 * rect = use every kit-coloured pixel inside it (black shoes stop the flood),
 * exclude = circles [x, y, r] never recoloured (open mouths in the kick pose).
 */
export const OVERRIDES = {
  'lena/idle': { rect: [0, 0.6, 1, 1] },
  'lena/kick': { rect: [0.35, 0.35, 1, 1], exclude: [[0.45, 0.5, 0.07]] },
  'yuki/kick': { rect: [0.52, 0.47, 1, 1] },
  'ravi/kick': { exclude: [[0.37, 0.38, 0.1]] },
};

export function shoeRegion(img, override) {
  if (override?.rect) {
    const { width: W, height: H } = img;
    const region = new Uint8Array(W * H);
    const [x0, y0, x1, y1] = override.rect;
    for (let y = Math.floor(y0 * H); y < Math.floor(y1 * H); y++) for (let x = Math.floor(x0 * W); x < Math.floor(x1 * W); x++) region[y * W + x] = 1;
    return region;
  }
  const { width: W, height: H, data } = img;
  const px = (i) => [data[i * 4], data[i * 4 + 1], data[i * 4 + 2], data[i * 4 + 3]];
  const isWhite = (i) => { const [r, g, b, a] = px(i); if (a < 128) return false; const [, s, v] = hsv(r, g, b); return s < 0.14 && v > 0.82; };
  // Never walk through outlines or skin (the neck joins the collar without an outline).
  const isSkin = (h, s, v) => h >= 4 && h <= 48 && s >= 0.12 && s <= 0.66 && v > 0.3;
  const passable = (i) => { const [r, g, b, a] = px(i); if (a < 128) return false; const [h, s, v] = hsv(r, g, b); return v > 0.3 && !isSkin(h, s, v); };
  // Largest white component = the sole.
  const seen = new Uint8Array(W * H);
  let best = [];
  for (let i = 0; i < W * H; i++) {
    if (seen[i] || !isWhite(i)) continue;
    const comp = [i]; seen[i] = 1;
    for (let k = 0; k < comp.length; k++) {
      const p = comp[k], x = p % W, y = (p - x) / W;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx, ny = y + dy; if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
        const q = ny * W + nx; if (!seen[q] && isWhite(q)) { seen[q] = 1; comp.push(q); }
      }
    }
    if (comp.length > best.length) best = comp;
  }
  // Flood from the sole through anything that is not a dark outline.
  const region = new Uint8Array(W * H);
  const stack = best.slice();
  for (const p of best) region[p] = 1;
  while (stack.length) {
    const p = stack.pop(), x = p % W, y = (p - x) / W;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, ny = y + dy; if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
      const q = ny * W + nx; if (!region[q] && passable(q)) { region[q] = 1; stack.push(q); }
    }
  }
  // Grow 2 px into the outline so edges of the recoloured parts stay clean.
  for (let pass = 0; pass < 2; pass++) {
    const add = [];
    for (let p = 0; p < W * H; p++) {
      if (region[p] || data[p * 4 + 3] < 128) continue;
      const x = p % W, y = (p - x) / W;
      if ((x > 0 && region[p - 1]) || (x < W - 1 && region[p + 1]) || (y > 0 && region[p - W]) || (y < H - 1 && region[p + W])) add.push(p);
    }
    for (const p of add) region[p] = 1;
  }
  return region;
}

if (import.meta.url === `file:///${process.argv[1].replace(/\\/g, '/')}`) {
  const [inp, out, preview, hueArg, themeArg] = process.argv.slice(2);
  const themeHue = Number(themeArg);
  const img = PNG.sync.read(readFileSync(inp));
  const key = inp.replace(/\\/g, '/').split('/').slice(-2).join('/').replace('.png', '');
  const ov = OVERRIDES[key];
  const region = shoeRegion(img, ov);
  for (const [cx, cy, cr] of ov?.exclude ?? []) {
    for (let y = 0; y < img.height; y++) for (let x = 0; x < img.width; x++) if ((x / img.width - cx) ** 2 + (y / img.height - cy) ** 2 < cr * cr) region[y * img.width + x] = 0;
  }
  const o = new PNG({ width: img.width, height: img.height });
  o.data.fill(0);
  for (let p = 0; p < img.width * img.height; p++) {
    if (!region[p]) continue;
    const [r, g, b, a] = [img.data[p * 4], img.data[p * 4 + 1], img.data[p * 4 + 2], img.data[p * 4 + 3]];
    const [, s, v] = hsv(r, g, b);
    // Coloured parts become light grey (tint multiplies), white stays white, outlines stay dark.
    const l = s > 0.3 ? Math.round(255 * Math.min(1, v * 1.08)) : Math.round(255 * v);
    o.data[p * 4] = o.data[p * 4 + 1] = o.data[p * 4 + 2] = l;
    // Only the character's own kit colour is replaced (teeth, emblem, laces keep theirs).
    const [h] = hsv(r, g, b);
    let dh = Math.abs(h - themeHue);
    if (dh > 180) dh = 360 - dh;
    o.data[p * 4 + 3] = s > 0.4 && dh < 32 ? a : 0;
  }
  writeFileSync(out, PNG.sync.write(o));
  if (preview) {
    const hue = Number(hueArg ?? 220);
    const pv = PNG.sync.read(readFileSync(inp));
    const t = [Math.cos((hue * Math.PI) / 180), Math.sin((hue * Math.PI) / 180)];
    const tint = hue === 45 ? [255, 200, 40] : [60, 120, 255];
    for (let p = 0; p < pv.width * pv.height; p++) {
      if (!o.data[p * 4 + 3]) continue;
      for (let c = 0; c < 3; c++) pv.data[p * 4 + c] = Math.round((o.data[p * 4] * tint[c]) / 255);
    }
    writeFileSync(preview, PNG.sync.write(pv));
  }
}
