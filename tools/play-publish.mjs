#!/usr/bin/env node
// Publishes the Google Play store listing, artwork and builds through the
// Android Publisher API (no dependencies: JWT via node:crypto, fetch).
//
//   node --use-system-ca tools/play-publish.mjs --key D:/Tools/play-api/foldera-sa.json --listings --images
//   node --use-system-ca tools/play-publish.mjs --key ... --aab <file.aab> [--track internal] [--draft]
//
// Text: docs/store/listing.json. Art: docs/store/img (icon-512, feature, 01..05).
// Promo videos: docs/store/video/youtube-links.json (sent with --listings).
// The production track is refused: production releases go out from Play Console.
import { createSign } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { existsSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';

const PKG = 'com.kafatenisi.app';
const API = 'https://androidpublisher.googleapis.com/androidpublisher/v3';
const UPLOAD = 'https://androidpublisher.googleapis.com/upload/androidpublisher/v3';
const ROOT = path.resolve(import.meta.dirname, '..');
const STORE = path.join(ROOT, 'docs/store');
// The website must stay: AdMob reads app-ads.txt from it (PUT replaces the whole resource).
const CONTACT = { contactEmail: 'ekremtekerek@gmail.com', contactWebsite: 'https://ekremtekerek.github.io', defaultLanguage: 'tr-TR' };

/** listing.json key -> Play language code. */
const LOCALES = {
  tr: 'tr-TR', en: 'en-US', de: 'de-DE', fr: 'fr-FR', es: 'es-ES', pt: 'pt-BR', it: 'it-IT',
  pl: 'pl-PL', nl: 'nl-NL', id: 'id', ru: 'ru-RU', uk: 'uk', ar: 'ar', hi: 'hi-IN',
  ja: 'ja-JP', ko: 'ko-KR', th: 'th', vi: 'vi', 'zh-CN': 'zh-CN', 'zh-TW': 'zh-TW',
};
/** Artwork goes to these languages; the others fall back to the default (tr-TR). */
const ART_LANGS = ['tr-TR', 'en-US'];

const args = process.argv.slice(2);
const flag = (n) => args.includes(`--${n}`);
const opt = (n, d = null) => {
  const i = args.indexOf(`--${n}`);
  return i >= 0 && args[i + 1] ? args[i + 1] : d;
};
const die = (m) => {
  console.error(`\n  ERROR: ${m}\n`);
  process.exit(1);
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function token(keyPath) {
  const sa = JSON.parse(await readFile(keyPath, 'utf8'));
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const now = Math.floor(Date.now() / 1000);
  const head = b64({ alg: 'RS256', typ: 'JWT' });
  const claim = b64({ iss: sa.client_email, scope: 'https://www.googleapis.com/auth/androidpublisher', aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600 });
  const signer = createSign('RSA-SHA256');
  signer.update(`${head}.${claim}`);
  const assertion = `${head}.${claim}.${signer.sign(sa.private_key).toString('base64url')}`;
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion }),
  });
  const body = await res.json();
  if (!res.ok) die(`token: ${JSON.stringify(body)}`);
  return body.access_token;
}

const RETRY = new Set([429, 500, 502, 503, 504]);
async function call(tok, method, url, { json, body, type } = {}) {
  const headers = { authorization: `Bearer ${tok}` };
  let payload = body;
  if (json !== undefined) {
    headers['content-type'] = 'application/json';
    payload = JSON.stringify(json);
  } else if (type) headers['content-type'] = type;
  let last = '';
  for (let attempt = 1; attempt <= 5; attempt++) {
    try {
      const res = await fetch(url, { method, headers, body: payload });
      const text = await res.text();
      if (res.ok) return text ? JSON.parse(text) : {};
      last = `${res.status} ${text.slice(0, 500)}`;
      if (!RETRY.has(res.status)) break;
    } catch (e) {
      last = e.message;
    }
    await sleep(1000 * 2 ** attempt);
  }
  die(`${method} ${url.replace(UPLOAD, '').replace(API, '')}\n  ${last}`);
}

const keyPath = opt('key');
if (!keyPath || !existsSync(keyPath)) die('--key <service-account.json> required');
const track = opt('track', 'internal');
if (track === 'production') die('production is released from Play Console, not this script');
const aab = opt('aab');
if (!flag('listings') && !flag('images') && !aab) die('nothing to do: --listings, --images and/or --aab <file>');

const tok = await token(keyPath);
const edit = await call(tok, 'POST', `${API}/applications/${PKG}/edits`, { json: {} });
const E = `${API}/applications/${PKG}/edits/${edit.id}`;
const EU = `${UPLOAD}/applications/${PKG}/edits/${edit.id}`;
console.log(`edit ${edit.id}`);

if (flag('listings')) {
  await call(tok, 'PUT', `${E}/details`, { json: CONTACT });
  const listing = JSON.parse(await readFile(path.join(STORE, 'listing.json'), 'utf8'));
  // Localized promo videos (YouTube); a locale without one falls back to English.
  const videosFile = path.join(STORE, 'video/youtube-links.json');
  const videos = existsSync(videosFile) ? JSON.parse(await readFile(videosFile, 'utf8')) : {};
  for (const [key, lang] of Object.entries(LOCALES)) {
    const l = listing[key];
    if (!l) die(`listing.json has no ${key}`);
    if (l.title.length > 30 || l.short.length > 80 || l.full.length > 4000) die(`${key} is over the limits`);
    const video = videos[key] ?? videos.en;
    await call(tok, 'PUT', `${E}/listings/${lang}`, { json: { language: lang, title: l.title, shortDescription: l.short, fullDescription: l.full, ...(video && { video }) } });
    console.log(`  listing ${lang}${video ? ` + ${video}` : ''}`);
  }
}

if (flag('images')) {
  const img = path.join(STORE, 'img');
  const shots = readdirSync(img).filter((f) => /^\d\d\.png$/.test(f)).sort();
  const plan = {
    icon: ['icon-512.png'],
    featureGraphic: ['feature.png'],
    phoneScreenshots: shots,
    sevenInchScreenshots: shots,
    tenInchScreenshots: shots,
  };
  for (const lang of ART_LANGS) {
    for (const [type, files] of Object.entries(plan)) {
      await call(tok, 'DELETE', `${E}/listings/${lang}/${type}`);
      for (const f of files) {
        const body = await readFile(path.join(img, f));
        await call(tok, 'POST', `${EU}/listings/${lang}/${type}?uploadType=media`, { body, type: 'image/png' });
      }
      console.log(`  ${lang} ${type}: ${files.length}`);
    }
  }
}

if (aab) {
  if (!existsSync(aab)) die(`no such file: ${aab}`);
  console.log(`  uploading ${(statSync(aab).size / 1e6).toFixed(1)} MB...`);
  const b = await call(tok, 'POST', `${EU}/bundles?uploadType=media`, { body: await readFile(aab), type: 'application/octet-stream' });
  console.log(`  versionCode ${b.versionCode}`);
  // A never-published app only accepts draft releases.
  const status = flag('draft') ? 'draft' : 'completed';
  await call(tok, 'PUT', `${E}/tracks/${track}`, {
    json: { track, releases: [{ versionCodes: [String(b.versionCode)], status }] },
  });
  console.log(`  ${track}: versionCode ${b.versionCode} (${status})`);
}

await call(tok, 'POST', `${E}:commit${flag('no-review') ? '?changesNotSentForReview=true' : ''}`);
console.log('committed');
