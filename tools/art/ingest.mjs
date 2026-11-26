// Turns a generated image into a game-ready sprite:
// background removal (fal Bria RMBG 2.0) -> trim to content -> square pad ->
// downscale -> client/assets/resources/<dest>.png
//   node --use-system-ca tools/art/ingest.mjs <in.png> <dest-without-ext> [maxSize=512] [--keep-bg] [--bottom]
import { readFileSync, writeFileSync, mkdirSync, unlinkSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { PNG } from 'pngjs';
import { dataUri, run } from './fal.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const FFMPEG = process.env.FFMPEG ?? 'D:/Tools/ffmpeg/ffmpeg.exe';

export async function removeBackground(inPath) {
  const out = await run('fal-ai/bria/background/remove', { image_url: dataUri(inPath) });
  const url = out.image?.url ?? out.images?.[0]?.url;
  if (!url) throw new Error('bria: no image in response');
  return Buffer.from(await (await fetch(url)).arrayBuffer());
}

/** Crops to the non-transparent bounding box and pads to a centred square. */
export function trimSquare(pngBuf, padRatio = 0.04, bottom = false) {
  const src = PNG.sync.read(pngBuf);
  let minX = src.width, minY = src.height, maxX = -1, maxY = -1;
  for (let y = 0; y < src.height; y++) {
    for (let x = 0; x < src.width; x++) {
      if (src.data[(y * src.width + x) * 4 + 3] > 12) {
        if (x < minX) minX = x;
        if (y < minY) minY = y;
        if (x > maxX) maxX = x;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX < 0) throw new Error('image is fully transparent');
  const w = maxX - minX + 1;
  const h = maxY - minY + 1;
  const side = Math.ceil(Math.max(w, h) * (1 + padRatio * 2));
  const dst = new PNG({ width: side, height: side });
  dst.data.fill(0);
  const ox = Math.floor((side - w) / 2);
  // bottom: content sits on the square's bottom edge (feet on the ground).
  const oy = bottom ? side - h : Math.floor((side - h) / 2);
  for (let y = 0; y < h; y++) {
    const s = ((minY + y) * src.width + minX) * 4;
    const d = ((oy + y) * side + ox) * 4;
    src.data.copy(dst.data, d, s, s + w * 4);
  }
  return PNG.sync.write(dst);
}

export async function ingest(inPath, dest, maxSize = 512, keepBg = false, bottom = false) {
  const cut = keepBg ? readFileSync(inPath) : await removeBackground(inPath);
  const square = trimSquare(cut, 0.04, bottom);
  const out = join(ROOT, 'client', 'assets', 'resources', `${dest}.png`);
  mkdirSync(dirname(out), { recursive: true });
  const tmp = `${out}.tmp.png`;
  writeFileSync(tmp, square);
  execFileSync(FFMPEG, ['-v', 'error', '-y', '-i', tmp, '-vf', `scale='min(${maxSize},iw)':'min(${maxSize},ih)':flags=lanczos`, out]);
  unlinkSync(tmp);
  return out;
}

if (import.meta.url === `file:///${process.argv[1].replace(/\\/g, '/')}`) {
  const args = process.argv.slice(2).filter((a) => !a.startsWith('--'));
  const keepBg = process.argv.includes('--keep-bg');
  const [inPath, dest, max] = args;
  if (!inPath || !dest) {
    console.error('usage: ingest.mjs <in.png> <dest> [maxSize] [--keep-bg]');
    process.exit(2);
  }
  console.log(await ingest(inPath, dest, Number(max ?? 512), keepBg, process.argv.includes('--bottom')));
}
