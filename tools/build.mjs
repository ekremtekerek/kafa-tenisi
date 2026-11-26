// Headless Cocos Creator build. Creator exits with 36 on success.
//   node tools/build.mjs [platform] [extra;options]
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const CREATOR = process.env.COCOS_CREATOR ?? 'D:/Tools/CocosCreator-3.8.8/CocosCreator.exe';
const project = join(fileURLToPath(new URL('..', import.meta.url)), 'client');
const platform = process.argv[2] ?? 'web-mobile';
const extra = process.argv[3] ? `;${process.argv[3]}` : '';
const r = spawnSync(CREATOR, ['--project', project, '--build', `platform=${platform};debug=true;md5Cache=false${extra}`], { stdio: 'inherit' });
if (r.status === 36) {
  console.log(`build ${platform}: OK`);
  process.exit(0);
}
console.error(`build ${platform}: FAILED (exit ${r.status})`);
process.exit(1);
