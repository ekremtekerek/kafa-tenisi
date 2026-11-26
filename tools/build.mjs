// Headless Cocos Creator build. Creator exits with 36 on success.
//   node tools/build.mjs web-mobile
//   node tools/build.mjs android        (uses build-config/android.json)
import { existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const CREATOR = process.env.COCOS_CREATOR ?? 'D:/Tools/CocosCreator-3.8.8/CocosCreator.exe';
const project = join(ROOT, 'client');
const platform = process.argv[2] ?? 'web-mobile';
const config = join(ROOT, 'build-config', `${platform}.json`);
const opts = existsSync(config) ? `configPath=${config}` : `platform=${platform};debug=true;md5Cache=false`;
// Some machines lack the 64-bit cmd.exe (AV/policy); Cocos and Gradle spawn ComSpec.
const env = { ...process.env };
if (process.platform === 'win32' && !existsSync('C:/Windows/System32/cmd.exe') && existsSync('C:/Windows/SysWOW64/cmd.exe')) {
  // Remove every case variant (Git Bash passes COMSPEC) so only ours reaches the child.
  for (const k of Object.keys(env)) if (k.toLowerCase() === 'comspec') delete env[k];
  env.ComSpec = String.raw`C:\Windows\SysWOW64\cmd.exe`;
}
const r = spawnSync(CREATOR, ['--project', project, '--build', opts], { stdio: 'inherit', env });
if (r.status === 36) {
  if (platform === 'android' || platform === 'ios') {
    spawnSync(process.execPath, [join(ROOT, 'tools', 'native-app-names.mjs')], { stdio: 'inherit' });
  }
  console.log(`build ${platform}: OK`);
  process.exit(0);
}
console.error(`build ${platform}: FAILED (exit ${r.status})`);
process.exit(1);
