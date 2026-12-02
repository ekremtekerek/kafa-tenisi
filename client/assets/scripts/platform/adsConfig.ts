import { sys } from 'cc';
import { DEBUG } from 'cc/env';

/**
 * AdMob ids. Release builds use the real units of the AdMob app "Kafa Tenisi"
 * (app id ca-app-pub-6484682017091395~5218905061 in AndroidManifest.xml).
 * Debug builds (our own phones) use Google's public TEST units: tapping a real
 * ad during development counts as invalid traffic and can hurt the account.
 */
const LIVE = {
  rewarded: 'ca-app-pub-6484682017091395/9433161448',
  interstitial: 'ca-app-pub-6484682017091395/6806998105',
  rewardedInterstitial: 'ca-app-pub-6484682017091395/1575988190',
};
const TEST = {
  rewarded: 'ca-app-pub-3940256099942544/5224354917',
  interstitial: 'ca-app-pub-3940256099942544/1033173712',
  rewardedInterstitial: 'ca-app-pub-3940256099942544/5354046379',
};
/**
 * iOS is a separate AdMob app (its app id goes into Info.plist as
 * GADApplicationIdentifier: ca-app-pub-6484682017091395~8327715913, "Kafa Tenisi iOS").
 */
const LIVE_IOS = {
  rewarded: 'ca-app-pub-6484682017091395/9971970079',
  interstitial: 'ca-app-pub-6484682017091395/6958793928',
  rewardedInterstitial: 'ca-app-pub-6484682017091395/7336574582',
};
const TEST_IOS = {
  rewarded: 'ca-app-pub-3940256099942544/1712485313',
  interstitial: 'ca-app-pub-3940256099942544/4411468910',
  rewardedInterstitial: 'ca-app-pub-3940256099942544/6978759866',
};

const ios = sys.isNative && sys.os === sys.OS.IOS;
export const ADMOB = ios ? (DEBUG ? TEST_IOS : LIVE_IOS) : DEBUG ? TEST : LIVE;

const TEST_PREFIX = 'ca-app-pub-3940256099942544/';

/** True only when real ids are in use (release builds). */
export function adsAreLive(): boolean {
  return !ADMOB.rewarded.startsWith(TEST_PREFIX) && !ADMOB.interstitial.startsWith(TEST_PREFIX);
}

/** Interstitials: none in the first matches, then every other match (retention first). */
export const INTERSTITIAL_FREE_MATCHES = 3;
export const INTERSTITIAL_EVERY = 2;
