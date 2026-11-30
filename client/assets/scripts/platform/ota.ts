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

/** "6.3" > "6.2": compares dot-separated numbers. */
function compareVersions(a: string, b: string): number {
  const pa = a.split('.').map(Number);
  const pb = b.split('.').map(Number);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d) return d;
  }
  return 0;
}

/** How long the loading screen waits for the version check before going on without it. */
const CHECK_TIMEOUT_MS = 6000;

/**
 * Checks for and applies an update. Resolves true when files were installed
 * (the caller restarts the game), false otherwise (no update, offline, error:
 * the game simply starts with what it has).
 */
export function runOta(onProgress: (p: number) => void): Promise<boolean> {
  const b = boot();
  if (!sys.isNative || !b || !native.AssetsManager) return Promise.resolve(false);
  return new Promise((resolve) => {
    let settled = false;
    const am = new native.AssetsManager('project.manifest', b.root, compareVersions);
    const done = (installed: boolean) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      am.setEventCallback(null as unknown as (e: native.EventAssetsManager) => void);
      resolve(installed);
    };
    // Version check only: a slow network must not hold the loading screen.
    let checking = true;
    const timer = setTimeout(() => checking && done(false), CHECK_TIMEOUT_MS);
    const E = native.EventAssetsManager;
    am.setEventCallback((e) => {
      switch (e.getEventCode()) {
        case E.NEW_VERSION_FOUND:
          checking = false;
          clearTimeout(timer);
          am.update();
          break;
        case E.UPDATE_PROGRESSION:
          onProgress(Math.max(0, Math.min(1, e.getPercent())));
          break;
        case E.UPDATE_FINISHED: {
          // Bind the update to this store build, reset the crash counter, restart.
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
