// Build TaskRouter: join src/ files (order in tools/files.json) into dist/<manifest id>/{main.js,styles.css,manifest.json}.
// No dependencies. node tools/build.mjs
// A "/* @src <path> */" line before every file leads from a main.js line back to its file. The build also copies
// the plugin into the sample vault (not tracked by git), so switching the plugin off and on there tries the new build.
import fs from 'node:fs';
import { execFileSync } from 'node:child_process'; // build tool only, never in the plugin

const o = JSON.parse(fs.readFileSync('tools/files.json', 'utf8'));
const read = (f) => fs.readFileSync(f, 'utf8').replace(/\n$/, '');
const part = (f) => `/* @src ${f} */\n${read(f)}`;
const manifest = JSON.parse(fs.readFileSync(o.manifest, 'utf8'));

// one function scope round it all, so none of its top-level names leak into the global scope
const js = ['(() => {', read(o.header), ...o.core.map(part), ...o.plugin.map(part), `module.exports = ${o.main};`, '})();'].join('\n') + '\n';
const css = o.css.map((f) => `/* @src ${f} */\n${read(f)}`).join('\n') + '\n';

const dir = `dist/${manifest.id}`;
fs.rmSync(dir, { recursive: true, force: true });
fs.mkdirSync(dir, { recursive: true });
fs.writeFileSync(`${dir}/main.js`, js);
fs.writeFileSync(`${dir}/styles.css`, css);
fs.writeFileSync(`${dir}/manifest.json`, JSON.stringify(manifest, null, 2) + '\n');
fs.copyFileSync(o.manifest, 'manifest.json'); // the community list reads manifest.json at the repo root
execFileSync(process.execPath, ['--check', `${dir}/main.js`]);

const sample = `sample vault/.obsidian/plugins/${manifest.id}`;
if (fs.existsSync('sample vault/.obsidian')) {
  fs.mkdirSync(sample, { recursive: true });
  for (const f of ['main.js', 'styles.css', 'manifest.json']) fs.copyFileSync(`${dir}/${f}`, `${sample}/${f}`);
}
console.log(`built ${dir} (${manifest.version}, ${js.split('\n').length} lines)`);
