// Headless Cocos Creator build. Creator exits with 36 on success.
//   node tools/build.mjs web-mobile
//   node tools/build.mjs android   (build-config/android.json, then Gradle -> APK)
import { existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { delimiter, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const CREATOR = process.env.COCOS_CREATOR ?? 'D:/Tools/CocosCreator-3.8.8/CocosCreator.exe';
const JAVA_HOME = process.env.KT_JAVA_HOME ?? 'D:/Tools/jdk17/jdk-17.0.20.1+1';
const GRADLE_HOME = process.env.GRADLE_USER_HOME ?? 'D:/Tools/gradle-home';
/** Holds a copy of SysWOW64\cmd.exe for machines where System32\cmd.exe is missing. */
const CMD_SHIM = 'D:/Tools/cmd-shim';

const project = join(ROOT, 'client');
const platform = process.argv[2] ?? 'web-mobile';
const config = join(ROOT, 'build-config', `${platform}.json`);
const opts = existsSync(config) ? `configPath=${config}` : `platform=${platform};debug=true;md5Cache=false`;

/**
 * Some machines lack the 64-bit cmd.exe (AV/policy). Cocos/Node spawn %ComSpec%,
 * ninja spawns plain "cmd.exe" from PATH: fix both for child processes only.
 */
function buildEnv() {
  const env = { ...process.env };
  if (process.platform !== 'win32' || existsSync('C:/Windows/System32/cmd.exe')) return env;
  for (const k of Object.keys(env)) if (k.toLowerCase() === 'comspec') delete env[k];
  env.ComSpec = String.raw`C:\Windows\SysWOW64\cmd.exe`;
  if (existsSync(join(CMD_SHIM, 'cmd.exe'))) {
    const pathKey = Object.keys(env).find((k) => k.toLowerCase() === 'path') ?? 'Path';
    env[pathKey] = `${CMD_SHIM}${delimiter}${env[pathKey] ?? ''}`;
  } else {
    console.warn(`warning: ${CMD_SHIM}\\cmd.exe missing; native (ninja) steps will fail`);
  }
  return env;
}

const env = buildEnv();
const r = spawnSync(CREATOR, ['--project', project, '--build', opts], { stdio: 'inherit', env });
if (r.status !== 36) {
  console.error(`build ${platform}: FAILED (exit ${r.status})`);
  process.exit(1);
}

if (platform === 'android' || platform === 'ios') {
  spawnSync(process.execPath, [join(ROOT, 'tools', 'native-app-names.mjs')], { stdio: 'inherit' });
}

if (platform === 'android') {
  // Cocos only generates the Gradle project from the CLI: compile the APK here.
  const proj = join(project, 'build', 'android', 'proj');
  const g = spawnSync(
    join(JAVA_HOME, 'bin', 'java.exe'),
    ['-classpath', join(proj, 'gradle', 'wrapper', 'gradle-wrapper.jar'), 'org.gradle.wrapper.GradleWrapperMain', 'assembleDebug', '--console=plain'],
    { cwd: proj, stdio: 'inherit', env: { ...env, JAVA_HOME, GRADLE_USER_HOME: GRADLE_HOME } },
  );
  if (g.status !== 0) {
    console.error('gradle assembleDebug: FAILED');
    process.exit(1);
  }
  // A killed earlier build can leave stale asset intermediates: Gradle then
  // "succeeds" with an APK that has no main.js (black screen on launch).
  const apk = join(proj, 'build', 'kafa-tenisi', 'outputs', 'apk', 'debug', 'kafa-tenisi-debug.apk');
  const z = spawnSync(join(JAVA_HOME, 'bin', 'jar.exe'), ['tf', apk], { encoding: 'utf8' });
  if (!(z.stdout ?? '').split(/\r?\n/).includes('assets/main.js')) {
    console.error('APK has no assets/main.js: delete client/build/android/proj/build/kafa-tenisi/intermediates and rebuild');
    process.exit(1);
  }
}
console.log(`build ${platform}: OK`);
