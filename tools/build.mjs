// Build TaskRouter: join src/ files (order in tools/files.json) into dist/<manifest id>/{main.js,styles.css,manifest.json}.
// No dependencies. node tools/build.mjs [--release]  (without --release: a beta, <next>-beta.<N>, tools/version.mjs)
// A "/* @src <path> */" line before every file leads from a main.js line back to its file. The build also copies
// the plugin into the sample vault (not tracked by git), so switching the plugin off and on there tries the new build.
import fs from 'node:fs';
import { execFileSync } from 'node:child_process'; // build tool only, never in the plugin
import { releaseNotes } from './release-notes.mjs';
import { betaVersion, gitInfo } from './version.mjs';

const o = JSON.parse(fs.readFileSync('tools/files.json', 'utf8'));
const read = (f) => fs.readFileSync(f, 'utf8').replace(/\n$/, '');
const part = (f) => `/* @src ${f} */\n${read(f)}`;
const manifest = JSON.parse(fs.readFileSync(o.manifest, 'utf8'));
// a development build is <next>-beta.<N>; tools/release.sh and the release workflow pass --release (the manifest's X.Y.Z)
const RELEASE = process.argv.includes('--release');
const notesDir = 'docs/release-notes';
const noteNames = fs.readdirSync(notesDir).filter((f) => /^\d+\.\d+\.\d+\.md$/.test(f));
const version = RELEASE ? manifest.version : betaVersion({ ...gitInfo(), manifest: manifest.version, notes: noteNames.map((f) => f.slice(0, -3)) });
// the version and the last few release notes, for What's new (src/plugin/notes.js)
const notes = releaseNotes(Object.fromEntries(noteNames.map((f) => [f, read(`${notesDir}/${f}`)])));
const built = `/* @src manifest + docs/release-notes (tools/build.mjs) */\nconst TR_VERSION = ${JSON.stringify(version)};\nconst TR_NOTES = ${JSON.stringify(notes)};`;

// one function scope round it all, so none of its top-level names leak into the global scope
const js = ['(() => {', read(o.header), built, ...o.core.map(part), ...o.plugin.map(part), `module.exports = ${o.main};`, '})();'].join('\n') + '\n';
const css = o.css.map((f) => `/* @src ${f} */\n${read(f)}`).join('\n') + '\n';

const dir = `dist/${manifest.id}`;
fs.rmSync(dir, { recursive: true, force: true });
fs.mkdirSync(dir, { recursive: true });
fs.writeFileSync(`${dir}/main.js`, js);
fs.writeFileSync(`${dir}/styles.css`, css);
fs.writeFileSync(`${dir}/manifest.json`, JSON.stringify({ ...manifest, version }, null, 2) + '\n');
fs.copyFileSync(o.manifest, 'manifest.json'); // the community list reads manifest.json at the repo root
execFileSync(process.execPath, ['--check', `${dir}/main.js`]);

const sample = `sample vault/.obsidian/plugins/${manifest.id}`;
if (fs.existsSync('sample vault/.obsidian')) {
  fs.mkdirSync(sample, { recursive: true });
  for (const f of ['main.js', 'styles.css', 'manifest.json']) fs.copyFileSync(`${dir}/${f}`, `${sample}/${f}`);
}
console.log(`built ${dir} (${version}, ${js.split('\n').length} lines)`);
