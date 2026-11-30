// Over-the-air updates (Cocos hot update) for the Android game.
//
//   node tools/ota.mjs prepare <dataDir> <base>   (called by build.mjs after the Cocos build)
//       patches main.js with the boot prelude and bundles project.manifest "<base>.0"
//   KT_VERSION_CODE=<n> node tools/ota.mjs publish
//       Cocos build (no Gradle), then uploads src/ + assets/ as revision <n>.<rev+1>
//       to the game server; phones on store version code <n> pick it up on next start.
//
// Server layout (Hetzner, served by the game server at /ota/):
//   /data/ota/android/<base>/version.manifest, project.manifest   (written last)
//   /data/ota/android/<base>/<rev>/src/..., assets/...             (one folder per revision)
// Only JS and assets travel this way; Android code needs a store release.
import { createHash } from 'node:crypto';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const ROOT = path.resolve(import.meta.dirname, '..');
const HOST = process.env.KT_OTA_HOST ?? 'https://kafatenisi.2-28-30-229.sslip.io';
const SSH = { key: process.env.KT_SSH_KEY ?? `${process.env.USERPROFILE ?? process.env.HOME}/.ssh/destera-hetzner`, host: 'root@2.28.30.229' };
const REMOTE_DIR = '/var/lib/docker/volumes/kafatenisi_data/_data/ota/android';
/** What updates carry (paths relative to the build's data folder). */
const PARTS = ['src', 'assets'];
const MARK = '// --- kafa-tenisi OTA boot ---';
/**
 * One file that differs in every revision. Cocos 3.8.8 crashes (SIGSEGV) when a
 * newer manifest has no changed file: it then reports "finished" to JS from a
 * worker thread (AssetsManagerEx::prepareUpdateAsync -> updateSucceed). With
 * this file there is always at least one download, which reports on the right thread.
 */
const REV_FILE = 'src/ota-rev.json';

const base = (code) => `${HOST}/ota/android/${code}`;

/** Runs first in main.js: update folder first in the search paths, with two safety nets. */
function prelude(code) {
  return `${MARK}
(function () {
  try {
    var fu = jsb.fileUtils;
    var root = fu.getWritablePath() + 'ota/';
    var base = '${code}';
    globalThis.__ktOtaBoot = { root: root, base: base };
    if (!fu.isDirectoryExist(root)) return;
    var ok = fu.getStringFromFile(root + 'base.txt') === base && fu.isFileExist(root + 'project.manifest');
    var boots = parseInt(fu.getStringFromFile(root + 'boots.txt') || '0', 10) || 0;
    // A new store version (its own code is newer), or an update that failed to
    // reach the lobby twice in a row: drop it and run what the APK has.
    if (!ok || boots >= 2) {
      fu.removeDirectory(root);
      return;
    }
    fu.writeStringToFile(String(boots + 1), root + 'boots.txt');
    var paths = fu.getSearchPaths();
    if (paths.indexOf(root) !== 0) {
      paths.unshift(root);
      fu.setSearchPaths(paths);
    }
  } catch (e) {
    console.error('ota boot: ' + e);
  }
})();
`;
}

function walk(dir, rel = '') {
  const out = [];
  for (const name of readdirSync(path.join(dir, rel))) {
    const r = rel ? `${rel}/${name}` : name;
    if (statSync(path.join(dir, r)).isDirectory()) out.push(...walk(dir, r));
    else out.push(r);
  }
  return out;
}

export function manifest(dataDir, code, rev) {
  writeFileSync(path.join(dataDir, REV_FILE), JSON.stringify({ version: `${code}.${rev}` }));
  const assets = {};
  for (const part of PARTS) {
    for (const f of walk(dataDir, part)) {
      const buf = readFileSync(path.join(dataDir, f));
      assets[f] = { size: buf.length, md5: createHash('md5').update(buf).digest('hex') };
    }
  }
  const head = {
    packageUrl: `${base(code)}/${rev}/`,
    remoteManifestUrl: `${base(code)}/project.manifest`,
    remoteVersionUrl: `${base(code)}/version.manifest`,
    version: `${code}.${rev}`,
    engineVersion: '3.8.8',
  };
  return { project: { ...head, assets, searchPaths: [] }, version: head };
}

/** After the Cocos build: boot prelude + the bundled manifest (revision 0). */
export function prepare(dataDir, code) {
  const mainJs = path.join(dataDir, 'main.js');
  let src = readFileSync(mainJs, 'utf8');
  if (src.includes(MARK)) src = src.slice(src.indexOf('})();', src.indexOf(MARK)) + 6);
  writeFileSync(mainJs, prelude(code) + src);
  const { project } = manifest(dataDir, code, 0);
  writeFileSync(path.join(dataDir, 'project.manifest'), JSON.stringify(project));
  console.log(`ota: main.js patched, project.manifest ${project.version} (${Object.keys(project.assets).length} files)`);
}

const ssh = (cmd, input) => execFileSync('ssh', ['-i', SSH.key, '-o', 'BatchMode=yes', SSH.host, cmd], { input, encoding: input ? undefined : 'utf8', maxBuffer: 1 << 28 });

async function publish() {
  const code = process.env.KT_VERSION_CODE;
  if (!code) throw new Error('KT_VERSION_CODE (the store version code these phones run) is required');
  // Cocos build only: the same scripts/assets a store build would carry.
  const b = spawnSync(process.execPath, [path.join(ROOT, 'tools/build.mjs'), 'android-release'], { stdio: 'inherit', env: { ...process.env, KT_SKIP_GRADLE: '1' } });
  if (b.status !== 0) throw new Error('build failed');
  const dataDir = path.join(ROOT, 'client/build/android-release/data');

  let rev = 1;
  try {
    const v = await (await fetch(`${base(code)}/version.manifest`)).json();
    rev = Number(String(v.version).split('.')[1]) + 1;
  } catch {
    // first update for this store version
  }
  const { project, version } = manifest(dataDir, code, rev);

  // Files first (own folder), manifests last: a phone never sees a manifest whose files are missing.
  const stage = mkdtempSync(path.join(tmpdir(), 'kt-ota-'));
  const tar = path.join(stage, 'ota.tar');
  execFileSync('tar', ['--force-local', '-cf', tar, '-C', dataDir, ...PARTS]);
  const dest = `${REMOTE_DIR}/${code}`;
  ssh(`mkdir -p ${dest}/${rev} && tar -xf - -C ${dest}/${rev}`, readFileSync(tar));
  ssh(`cat > ${dest}/project.manifest.tmp && mv ${dest}/project.manifest.tmp ${dest}/project.manifest`, JSON.stringify(project));
  ssh(`cat > ${dest}/version.manifest.tmp && mv ${dest}/version.manifest.tmp ${dest}/version.manifest`, JSON.stringify(version));
  // Keep the last three revisions (phones mid-download may still read the previous one).
  ssh(`cd ${dest} && ls -1d [0-9]* 2>/dev/null | sort -n | head -n -3 | xargs -r rm -rf; chown -R 1000:1000 ${REMOTE_DIR}`);
  rmSync(stage, { recursive: true, force: true });

  const check = await (await fetch(`${base(code)}/version.manifest`)).json();
  console.log(`ota: published ${check.version} for store version ${code} (${Object.keys(project.assets).length} files)`);
}

const isCli = process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
const [cmd, a, b] = isCli ? process.argv.slice(2) : [];
if (cmd === 'prepare') prepare(a, b);
else if (cmd === 'publish') await publish();
else if (cmd) {
  console.error('usage: ota.mjs prepare <dataDir> <code> | publish');
  process.exit(1);
}
