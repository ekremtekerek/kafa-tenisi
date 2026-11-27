/**
 * AdMob ids. Until the real AdMob app exists these are Google's public TEST
 * ids: test ads show and nothing is earned. Before release fill in BOTH the
 * unit ids here AND the app id in native/engine/android/app/AndroidManifest.xml
 * (a test app id there makes the SDK serve nothing real, silently).
 */
export const ADMOB = {
  rewarded: 'ca-app-pub-3940256099942544/5224354917',
  interstitial: 'ca-app-pub-3940256099942544/1033173712',
};

const TEST_PREFIX = 'ca-app-pub-3940256099942544/';

/** True only when real ids are configured (release checklist). */
export function adsAreLive(): boolean {
  return !ADMOB.rewarded.startsWith(TEST_PREFIX) && !ADMOB.interstitial.startsWith(TEST_PREFIX);
}

/** Interstitials: none in the first matches, then every other match (retention first). */
export const INTERSTITIAL_FREE_MATCHES = 3;
export const INTERSTITIAL_EVERY = 2;
