#!/usr/bin/env node
// Creates or updates the in-app products on Google Play (Android Publisher API).
//   node --use-system-ca tools/play-products.mjs --key D:/Tools/play-api/foldera-sa.json
// Base prices are in USD; Play converts them to every other currency.
// Ids must match client/assets/scripts/platform/store.ts.
import { createSign } from 'node:crypto';
import { readFile } from 'node:fs/promises';

const PKG = 'com.kafatenisi.app';
const API = `https://androidpublisher.googleapis.com/androidpublisher/v3/applications/${PKG}`;

/** id -> [USD, tr title, tr description, en title, en description] */
const PRODUCTS = {
  kt_gems_80: [0.99, '80 Elmas', 'Paket, altın ve kart almak için 80 elmas.', '80 Gems', '80 gems for packs, coins and cards.'],
  kt_gems_500: [4.99, '500 Elmas', 'Paket, altın ve kart almak için 500 elmas.', '500 Gems', '500 gems for packs, coins and cards.'],
  kt_gems_1200: [9.99, '1200 Elmas', 'Paket, altın ve kart almak için 1200 elmas.', '1200 Gems', '1200 gems for packs, coins and cards.'],
  kt_noads: [2.99, 'Reklamları Kaldır', 'Maç aralarındaki reklamlar kalıcı olarak kalkar. Ödüllü videolar isteğe bağlı kalır.', 'Remove Ads', 'Removes the ads between matches for good. Rewarded videos stay optional.'],
  kt_club30: [4.99, 'Kulüp Kartı (30 gün)', '30 gün reklamsız oyun, hemen 20.000 altın ve 100 elmas.', 'Club Card (30 days)', '30 days without ads, plus 20,000 coins and 100 gems right away.'],
  kt_goldpass: [4.99, 'Sezon Bileti', 'Bu sezonun altın ödül yolunu açar.', 'Season Pass', 'Unlocks this season’s gold reward track.'],
};

const args = process.argv.slice(2);
const keyPath = args[args.indexOf('--key') + 1];
if (!keyPath || args.indexOf('--key') < 0) throw new Error('--key <service-account.json> required');

async function token() {
  const sa = JSON.parse(await readFile(keyPath, 'utf8'));
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const now = Math.floor(Date.now() / 1000);
  const head = b64({ alg: 'RS256', typ: 'JWT' });
  const claim = b64({ iss: sa.client_email, scope: 'https://www.googleapis.com/auth/androidpublisher', aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600 });
  const s = createSign('RSA-SHA256');
  s.update(`${head}.${claim}`);
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${head}.${claim}.${s.sign(sa.private_key).toString('base64url')}` }),
  });
  return (await res.json()).access_token;
}

const tok = await token();
const toMoney = (currencyCode, v) => ({ currencyCode, units: String(Math.floor(v)), nanos: Math.round((v - Math.floor(v)) * 1e9) });
async function call(method, path, body) {
  const res = await fetch(API + path, { method, headers: { authorization: 'Bearer ' + tok, 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  const text = await res.text();
  if (!res.ok) throw new Error(method + ' ' + path + ': ' + res.status + ' ' + text.slice(0, 400));
  return text ? JSON.parse(text) : {};
}
const OPTION_ID = 'buy';
for (const [productId, [usd, trT, trD, enT, enD]] of Object.entries(PRODUCTS)) {
  // Google's own conversion for every region (rounded to local price points).
  const conv = await call('POST', '/pricing:convertRegionPrices', { price: toMoney('USD', usd) });
  const body = {
    packageName: PKG,
    productId,
    listings: [
      { languageCode: 'tr-TR', title: trT, description: trD },
      { languageCode: 'en-US', title: enT, description: enD },
    ],
    purchaseOptions: [
      {
        purchaseOptionId: OPTION_ID,
        buyOption: { legacyCompatible: true, multiQuantityEnabled: false },
        regionalPricingAndAvailabilityConfigs: Object.entries(conv.convertedRegionPrices).map(([regionCode, r]) => ({ regionCode, price: r.price, availability: 'AVAILABLE' })),
        newRegionsConfig: { usdPrice: conv.convertedOtherRegionsPrice.usdPrice, eurPrice: conv.convertedOtherRegionsPrice.eurPrice, availability: 'AVAILABLE' },
      },
    ],
  };
  const version = encodeURIComponent(conv.regionVersion.version);
  await call('PATCH', '/onetimeproducts/' + productId + '?allowMissing=true&regionsVersion.version=' + version + '&updateMask=listings,purchaseOptions', body);
  await call('POST', '/oneTimeProducts/' + productId + '/purchaseOptions:batchUpdateStates', {
    requests: [{ activatePurchaseOptionRequest: { packageName: PKG, productId, purchaseOptionId: OPTION_ID } }],
  });
  const tr = conv.convertedRegionPrices.TR?.price;
  const saved = await call('GET', '/oneTimeProducts/' + productId);
  console.log('  ' + productId + ': ' + usd + ' USD, TR ' + (tr ? tr.units + ' ' + tr.currencyCode : '?') + ', ' + saved.purchaseOptions.map((o) => o.state).join(','));
}
