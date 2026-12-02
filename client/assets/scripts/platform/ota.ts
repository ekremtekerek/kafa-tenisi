import { native, sys } from 'cc';

/**
 * Over-the-air updates (Cocos hot update): new game code and assets without a
 * store release. The APK ships project.manifest (version "<versionCode>.0",
 * written by tools/ota.mjs). On start we compare with the server's
 * version.manifest; when it is newer, only the changed files are downloaded into
 * <writable>/ota/ and the game restarts. main.js (patched at build time) puts
 * that folder first in the search paths, wipes it when the store version
 * changed, and falls back to the APK after two failed starts in a row.
 *
 * Only JS and assets travel this way: Android code, permissions, SDKs still
 * need a store release.
 */
interface OtaBoot {
  root: string;
  base: string;
}

/** Written by the main.js prelude (see tools/ota.mjs). */
const boot = (): OtaBoot | null => (globalThis as { __ktOtaBoot?: OtaBoot }).__ktOtaBoot ?? null;

/** How long the loading screen waits for the version check before going on without it. */
const CHECK_TIMEOUT_MS = 6000;

/**
 * Kept for the whole run: the engine downloads on its own threads and calls back
 * into this object; it must never be collected while it works. The engine's own
 * version comparison already orders "7.1" after "7.0". (A revision with no changed
 * file crashes the engine; tools/ota.mjs makes sure that never happens.)
 */
let manager: native.AssetsManager | null = null;

/**
 * Checks for and applies an update. Resolves true when files were installed
 * (the caller restarts the game), false otherwise (no update, offline, error:
 * the game simply starts with what it has). When the check is slower than
 * CHECK_TIMEOUT_MS the game goes on and the update finishes in the background,
 * taking effect on the next start.
 */
export function runOta(onProgress: (p: number) => void): Promise<boolean> {
  const b = boot();
  // Never on iOS: App Store rules (2.5.2) forbid downloading code; iOS updates go through the store.
  if (!sys.isNative || sys.os === sys.OS.IOS || !b || !native.AssetsManager || manager) return Promise.resolve(false);
  return new Promise((resolve) => {
    let settled = false;
    const am = new native.AssetsManager('project.manifest', b.root);
    manager = am;
    const done = (installed: boolean) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(installed);
    };
    const timer = setTimeout(() => done(false), CHECK_TIMEOUT_MS);
    // The engine also reports "progress" while checking (percent NaN): show it only for a real download.
    let downloading = false;
    const E = native.EventAssetsManager;
    am.setEventCallback((e) => {
      switch (e.getEventCode()) {
        case E.NEW_VERSION_FOUND:
          clearTimeout(timer);
          downloading = true;
          am.update();
          break;
        case E.UPDATE_PROGRESSION:
          if (!settled && downloading && Number.isFinite(e.getPercent())) onProgress(Math.max(0, Math.min(1, e.getPercent() / 100))); // engine: 0-100
          break;
        case E.UPDATE_FINISHED: {
          // Bind the update to this store build and reset the crash counter. During
          // the loading screen: restart now; in the background: next start.
          const fu = native.fileUtils;
          fu.writeStringToFile(b.base, b.root + 'base.txt');
          fu.writeStringToFile('0', b.root + 'boots.txt');
          done(true);
          break;
        }
        case E.UPDATE_FAILED:
        case E.ERROR_UPDATING:
        case E.ERROR_DECOMPRESS:
          // Missing files are retried on the next start.
          done(false);
          break;
        case E.ALREADY_UP_TO_DATE:
        case E.ERROR_NO_LOCAL_MANIFEST:
        case E.ERROR_DOWNLOAD_MANIFEST:
        case E.ERROR_PARSE_MANIFEST:
          done(false);
          break;
      }
    });
    am.checkUpdate();
  });
}

/** The game reached the lobby: an installed update is good, keep it. */
export function otaStarted(): void {
  const b = boot();
  if (!sys.isNative || !b) return;
  if (native.fileUtils.isFileExist(b.root + 'boots.txt')) native.fileUtils.writeStringToFile('0', b.root + 'boots.txt');
}

/** The installed update's revision ("7.3" -> 3), 0 when running what the APK has. */
export function otaRevision(): number {
  const b = boot();
  if (!sys.isNative || !b) return 0;
  const fu = native.fileUtils;
  if (fu.getStringFromFile(b.root + 'base.txt') !== b.base) return 0;
  try {
    const m = JSON.parse(fu.getStringFromFile(b.root + 'project.manifest')) as { version?: string };
    return Number(String(m.version ?? '').split('.')[1]) || 0;
  } catch {
    return 0;
  }
}
