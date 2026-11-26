// Writes chars/<id>/meta.json: how to scale/offset the kick pose so the head
// stays exactly where (and as big as) it is in the idle pose.
//   node tools/art/char-meta.mjs deniz kofi ...
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { measureHead } from './measure-head.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const CHARS = join(ROOT, 'client', 'assets', 'resources', 'chars');

for (const id of process.argv.slice(2)) {
  const idle = measureHead(join(CHARS, id, 'idle.png'));
  const kick = measureHead(join(CHARS, id, 'kick.png'));
  const s = idle.headW / kick.headW;
  // Offsets in units of the figure size, for a sprite anchored at bottom-centre.
  const meta = {
    kickScale: +s.toFixed(4),
    kickDx: +((idle.headCx - 0.5) - (kick.headCx - 0.5) * s).toFixed(4),
    kickDy: +((1 - idle.top) - (1 - kick.top) * s).toFixed(4),
  };
  writeFileSync(join(CHARS, id, 'meta.json'), JSON.stringify(meta, null, 2) + '\n');
  console.log(id, meta);
}
