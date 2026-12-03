import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const dshBin = process.env.DSH_BIN || 'dsh';
const dshArgs = process.env.DSH_CLI_ARGS ? JSON.parse(process.env.DSH_CLI_ARGS) : [];
const work = await mkdtemp(join(tmpdir(), 'milkyfrog-clean-profile-'));
const home = join(work, 'home');
const profile = `milkyfrog-clean-${Date.now()}`;
const npm = 'npm';

const run = (command, args, env = {}, options = {}) => execFileSync(command, args, {
  cwd: root,
  env: { ...process.env, ...env },
  encoding: 'utf8',
  stdio: ['ignore', 'pipe', 'pipe'],
  windowsHide: true,
  shell: options.shell === true,
});

try {
  const packed = run(npm, ['pack', '--silent', '--pack-destination', work], {}, { shell: process.platform === 'win32' }).trim().split(/\r?\n/u).pop();
  const tarball = join(work, packed);
  const env = { ...process.env, DSH_HOME: home };
  if (process.platform === 'win32' && /\.exe$/iu.test(dshBin)) env.ELECTRON_RUN_AS_NODE = '1';
  run(dshBin, [...dshArgs, 'plugin', '--profile', profile, 'add', tarball, '--ignore-scripts'], env);
  const dump = run(dshBin, [...dshArgs, '--profile', profile, '--dump-config'], env);
  assert.match(dump, /milkyfrog-remotion/u, 'bundle line missing from clean profile config');
  assert.match(dump, /id:\s*milkyfrog-remotion/u, 'plugin entry missing from clean profile config');
  const profilePackage = JSON.parse(await readFile(join(home, 'profiles', profile, 'package.json'), 'utf8'));
  assert.ok(profilePackage.dsh.profile.bundles.includes('milkyfrog-remotion'), 'bundle not registered in clean profile package');
  console.log(`clean-profile ok: ${profile}`);
} finally {
  await rm(work, { recursive: true, force: true });
}
