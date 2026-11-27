// Rasterises the flag-icons SVGs (MIT, https://github.com/lipis/flag-icons)
// into ONE atlas so the game draws any flag with a single texture.
//   node tools/art/flags-atlas.mjs <flag-icons package dir> <out dir>
// Writes <out>/flags.png (CELL_W x CELL_H cells, COLS per row) and
// <out>/flags.json { cols, w, h, codes: ["ad", "ae", ...] } (index = cell).
import { readdirSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright-core';

const [pkg, out] = process.argv.slice(2);
const CELL_W = 64;
const CELL_H = 48;
const COLS = 16;
const dir = join(pkg, 'flags', '4x3');
const codes = readdirSync(dir)
  .filter((f) => f.endsWith('.svg'))
  .map((f) => f.replace('.svg', ''))
  .sort();
const rows = Math.ceil(codes.length / COLS);
const html = `<html><body style="margin:0;background:transparent">${codes
  .map((c, i) => {
    const svg = readFileSync(join(dir, `${c}.svg`), 'utf8');
    const uri = `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`;
    return `<img src="${uri}" style="position:absolute;left:${(i % COLS) * CELL_W}px;top:${Math.floor(i / COLS) * CELL_H}px;width:${CELL_W}px;height:${CELL_H}px">`;
  })
  .join('')}</body></html>`;

const browser = await chromium.launch({ executablePath: process.env.CHROME ?? 'D:/Tools/ms-playwright/chromium-1248/chrome-win64/chrome.exe' });
const page = await browser.newPage({ viewport: { width: COLS * CELL_W, height: rows * CELL_H }, deviceScaleFactor: 1 });
await page.setContent(html);
await page.waitForTimeout(500);
mkdirSync(out, { recursive: true });
await page.screenshot({ path: join(out, 'flags.png'), omitBackground: true });
await browser.close();
writeFileSync(join(out, 'flags.json'), JSON.stringify({ cols: COLS, w: CELL_W, h: CELL_H, codes }) + '\n');
console.log(`${codes.length} flags -> ${COLS * CELL_W}x${rows * CELL_H}`);
