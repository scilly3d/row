// Gets the repositories this one is built from, which stand beside it (../world and so on), and links them into node_modules, so that code asks for '@scilly3d/world/...'.
// npm install runs it. Safe to run again. parts.json says which: a name and its version (a tag or a commit), or for the data the folders that the tests read.
// One that is beside this already is used as it is, whatever its version: that is how a change is tried in several at once. `node tools/setup.mjs --pinned` puts each at the version in parts.json.
// `node tools/setup.mjs --newest` only looks for newer versions and writes them in parts.json.
import { execFileSync } from 'node:child_process';
import { existsSync, lstatSync, mkdirSync, readFileSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname, relative, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..'), file = resolve(root, 'parts.json'), parts = JSON.parse(readFileSync(file)), pinned = process.argv.includes('--pinned');
const git = (cwd, ...args) => execFileSync('git', args, { cwd, stdio: 'inherit' });
const link = (name, to) => {
  const at = resolve(root, 'node_modules', name); mkdirSync(dirname(at), { recursive: true });
  const there = lstatSync(at, { throwIfNoEntry: false }); if (there && !there.isSymbolicLink()) throw new Error(`node_modules/${name} is a real folder: delete node_modules and install again`);
  if (there) unlinkSync(at);
  if (process.platform === 'win32') symlinkSync(to, at, 'junction'); else symlinkSync(relative(dirname(at), to), at);
};

if (process.argv.includes('--newest')) {
  for (const name of Object.keys(parts).filter((n) => !Array.isArray(parts[n]))) {
    const tags = execFileSync('git', ['ls-remote', '--tags', `https://github.com/scilly3d/${name}`], { encoding: 'utf8' });
    const top = Math.max(0, ...[...tags.matchAll(/refs\/tags\/v(\d+)$/gm)].map((m) => +m[1])); if (top) parts[name] = `v${top}`;
  }
  writeFileSync(file, `${JSON.stringify(parts, null, 2)}\n`); console.log(parts); process.exit();
}

for (const [name, version] of Object.entries(parts).sort(([, a], [, b]) => Array.isArray(b) - Array.isArray(a))) { // the data first, as the world links to it
  const at = resolve(root, '..', name), some = Array.isArray(version), isNew = !existsSync(at);
  if (isNew) {
    console.log(`Getting ${name}…`); mkdirSync(at); git(at, 'init', '-q'); git(at, 'remote', 'add', 'origin', `https://github.com/scilly3d/${name}`);
    if (some) { git(at, 'config', 'remote.origin.promisor', 'true'); git(at, 'config', 'remote.origin.partialclonefilter', 'blob:none'); git(at, 'sparse-checkout', 'set', '--no-cone', ...version.map((v) => `/${v}/`)); }
  }
  if (isNew || (pinned && !some)) { git(at, 'fetch', '-q', '--depth', '1', ...(some ? ['--filter=blob:none'] : []), 'origin', some ? 'main' : version); git(at, '-c', 'advice.detachedHead=false', 'checkout', '-q', 'FETCH_HEAD'); }
  if (existsSync(resolve(at, 'package-lock.json')) && !existsSync(resolve(at, 'node_modules'))) execFileSync('npm', ['ci', '--omit=dev', '--no-audit', '--no-fund'], { cwd: at, stdio: 'inherit', shell: process.platform === 'win32' });
  link(`@scilly3d/${name}`, at);
}
if (parts.world) link('three', resolve(root, '../world/node_modules/three')); // one three.js for the app and the world
