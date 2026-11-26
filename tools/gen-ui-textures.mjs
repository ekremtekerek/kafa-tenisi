// Generates the tiny white UI textures (disc, ring, square) as real PNG assets.
// They are tinted at runtime (Sprite.color) and used for every translucent shape.
//   node tools/gen-ui-textures.mjs
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync } from 'node:zlib';

const OUT = join(fileURLToPath(new URL('..', import.meta.url)), 'client', 'assets', 'resources', 'ui');

const CRC_TABLE = new Uint32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
/** White RGBA PNG whose alpha comes from alphaAt(x, y) in 0..255. */
function png(size, alphaAt) {
  const raw = Buffer.alloc(size * (size * 4 + 1));
  for (let y = 0; y < size; y++) {
    const row = y * (size * 4 + 1);
    raw[row] = 0; // filter: none
    for (let x = 0; x < size; x++) {
      const i = row + 1 + x * 4;
      raw[i] = raw[i + 1] = raw[i + 2] = 255;
      raw[i + 3] = alphaAt(x, y);
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

const S = 128;
/** Anti-aliased coverage of a disc (inner = 0) or ring at a pixel centre. */
function coverage(x, y, inner) {
  const c = S / 2;
  const d = Math.hypot(x + 0.5 - c, y + 0.5 - c);
  const outer = c - 1;
  const a = Math.min(1, Math.max(0, outer - d + 0.5)) * (inner > 0 ? Math.min(1, Math.max(0, d - inner + 0.5)) : 1);
  return Math.round(a * 255);
}

mkdirSync(OUT, { recursive: true });
writeFileSync(join(OUT, 'disc.png'), png(S, (x, y) => coverage(x, y, 0)));
writeFileSync(join(OUT, 'ring.png'), png(S, (x, y) => coverage(x, y, S / 2 - 1 - 6)));
writeFileSync(join(OUT, 'white.png'), png(8, () => 255));
console.log('ui textures ->', OUT);
