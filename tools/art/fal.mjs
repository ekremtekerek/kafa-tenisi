// Minimal fal.ai client for the art pipeline (no SDK, no MCP needed).
//   node --use-system-ca tools/art/fal.mjs <model> <outPrefix> '<json input>'
// Saves every returned image as <outPrefix>[-n].png and prints the paths.
// The API key is read from D:\Tools\keys\fal.txt (or FAL_KEY) and never printed.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, extname } from 'node:path';

const KEY = process.env.FAL_KEY ?? readFileSync(process.env.FAL_KEY_FILE ?? 'D:/Tools/keys/fal.txt', 'utf8').trim();

/** Turns a local file path into a data URI so it can be passed as an image_url. */
export function dataUri(path) {
  const ext = extname(path).slice(1).toLowerCase() || 'png';
  return `data:image/${ext === 'jpg' ? 'jpeg' : ext};base64,${readFileSync(path).toString('base64')}`;
}

/** Runs a model synchronously and returns the parsed JSON response. */
export async function run(model, input) {
  // 429 = concurrency limit (10 per key): back off and retry.
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(`https://fal.run/${model}`, {
      method: 'POST',
      headers: { Authorization: `Key ${KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    });
    const text = await res.text();
    if (res.status === 429 && attempt < 8) {
      await new Promise((r) => setTimeout(r, 2000 * (attempt + 1)));
      continue;
    }
    if (!res.ok) throw new Error(`${model}: HTTP ${res.status} ${text.slice(0, 400)}`);
    return JSON.parse(text);
  }
}

/** Downloads every image in a fal response to outPrefix(-n).png. */
export async function saveImages(json, outPrefix) {
  const imgs = json.images ?? (json.image ? [json.image] : []);
  mkdirSync(dirname(outPrefix), { recursive: true });
  const paths = [];
  for (let i = 0; i < imgs.length; i++) {
    const url = imgs[i].url;
    const buf = url.startsWith('data:') ? Buffer.from(url.split(',')[1], 'base64') : Buffer.from(await (await fetch(url)).arrayBuffer());
    const p = imgs.length === 1 ? `${outPrefix}.png` : `${outPrefix}-${i + 1}.png`;
    writeFileSync(p, buf);
    paths.push(p);
  }
  return paths;
}

if (import.meta.url === `file:///${process.argv[1].replace(/\\/g, '/')}`) {
  const [model, outPrefix, json] = process.argv.slice(2);
  if (!model || !outPrefix) {
    console.error("usage: fal.mjs <model> <outPrefix> '<json input>'");
    process.exit(2);
  }
  const input = JSON.parse(json ?? '{}');
  for (const k of Object.keys(input)) {
    // "@path" values become data URIs (local reference images).
    if (typeof input[k] === 'string' && input[k].startsWith('@')) input[k] = dataUri(input[k].slice(1));
    if (Array.isArray(input[k])) input[k] = input[k].map((v) => (typeof v === 'string' && v.startsWith('@') ? dataUri(v.slice(1)) : v));
  }
  const t0 = Date.now();
  const out = await run(model, input);
  const paths = await saveImages(out, outPrefix);
  console.log(`${model} ${((Date.now() - t0) / 1000).toFixed(1)}s ->`, paths.join(' '));
}
