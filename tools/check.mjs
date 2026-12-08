// TaskRouter's rule checks: node tools/check.mjs dist
// Prints only failures and a one-line summary; exits 1 when anything fails. No dependencies.
//   - 100% local: no network, no child_process, no eval / new Function, no system notifications
//   - no innerHTML / outerHTML / insertAdjacentHTML (data could carry markup)
//   - timers: every setInterval through registerInterval; every setTimeout cleared somewhere
//   - notes changed only through writeNote / vault.process (no vault.modify / vault.create / adapter writes to notes)
//   - source files: target under 400 lines, 500 at most; every src file listed in tools/files.json
//   - manifest: fields present, the root copy matches, versions.json has the version
import fs from 'node:fs';
import path from 'node:path';

const dist = process.argv[2] || 'dist';
const o = JSON.parse(fs.readFileSync('tools/files.json', 'utf8'));
const manifest = JSON.parse(fs.readFileSync(o.manifest, 'utf8'));
const main = path.join(dist, manifest.id, 'main.js');
const fails = [];
const warns = [];
const fail = (m) => fails.push(m);

if (!fs.existsSync(main)) fail(`${main} is missing: run node tools/build.mjs first`);
else {
  const js = fs.readFileSync(main, 'utf8');
  const bad = [
    [/\bfetch\s*\(/, 'fetch() (network)'],
    [/XMLHttpRequest|WebSocket|EventSource|requestUrl|navigator\.sendBeacon/, 'a network request'],
    [/require\(\s*['"](child_process|http|https|net|tls|dgram)['"]\s*\)/, 'a Node network or shell module'],
    [/\beval\s*\(|new\s+Function\s*\(/, 'eval / new Function'],
    [/new\s+Notification\s*\(/, 'a system notification (froze Obsidian on Linux)'],
    [/\.(innerHTML|outerHTML)\s*=|insertAdjacentHTML/, 'HTML from text (innerHTML)'],
    [/vault\.(modify|create|append)\s*\(/, 'a note written outside writeNote / vault.process'],
  ];
  for (const [re, what] of bad) if (re.test(js)) fail(`main.js uses ${what}`);
  const intervals = js.match(/setInterval\(/g) || [];
  const registered = js.match(/registerInterval\(\s*window\.setInterval\(/g) || [];
  if (intervals.length !== registered.length) fail('a setInterval not wrapped in registerInterval (not stopped on unload)');
  for (const m of js.matchAll(/this\.(\w+)\s*=\s*window\.setTimeout\(/g)) if (!js.includes(`clearTimeout(this.${m[1]})`)) fail(`timer this.${m[1]} is never cleared`);
  const writes = js.match(/adapter\.write\(/g) || [];
  if (writes.length > 1) fail('adapter.write used for more than the move log');
}

const listed = new Set([o.header, ...o.core, ...o.plugin]);
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));
for (const f of walk('src').filter((f) => f.endsWith('.js'))) {
  const p = f.split(path.sep).join('/');
  if (!listed.has(p)) fail(`${p} isn't in tools/files.json`);
  const n = fs.readFileSync(f, 'utf8').split('\n').length;
  if (n > 500) fail(`${p} has ${n} lines (500 at most)`);
  else if (n > 400) warns.push(`${p} has ${n} lines (target under 400)`);
}
for (const k of ['id', 'name', 'version', 'minAppVersion', 'description', 'author']) if (!manifest[k]) fail(`manifest has no ${k}`);
if (manifest.isDesktopOnly !== false) fail('manifest: isDesktopOnly must be false (TaskRouter works on mobile)');
const root = fs.existsSync('manifest.json') ? JSON.parse(fs.readFileSync('manifest.json', 'utf8')) : null;
if (!root || root.version !== manifest.version) fail('manifest.json at the repo root differs from src/manifest.json: run the build');
const versions = fs.existsSync('versions.json') ? JSON.parse(fs.readFileSync('versions.json', 'utf8')) : {};
if (versions[manifest.version] !== manifest.minAppVersion) fail(`versions.json has no "${manifest.version}": "${manifest.minAppVersion}"`);

for (const w of warns) console.log(`note: ${w}`);
for (const f of fails) console.log(`✗ ${f}`);
console.log(fails.length ? `${fails.length} failure${fails.length === 1 ? '' : 's'}` : `✓ all checks passed${warns.length ? ` (${warns.length} note${warns.length === 1 ? '' : 's'})` : ''}`);
process.exit(fails.length ? 1 : 0);
