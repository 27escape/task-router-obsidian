// What's new and development builds: the build's helpers (tools/) and the plugin's window (src/plugin/notes.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { cmpVersion, releaseNotes } from '../tools/release-notes.mjs';
import { betaVersion } from '../tools/version.mjs';
import { makeApp, loadPlugin } from './fake-obsidian.mjs';

test('versions compare as numbers, a beta before its release', () => {
  assert.ok(cmpVersion('0.10.0', '0.9.0') > 0);
  assert.ok(cmpVersion('0.2.0-beta.3', '0.2.0') < 0);
  assert.ok(cmpVersion('0.2.0-beta.8', '0.2.0-beta.7') > 0);
  assert.ok(cmpVersion('0.2.0-beta.1', '0.1.2') > 0);
  assert.equal(cmpVersion('0.1.2', '0.1.2'), 0);
});

test('a development build is the next drafted release (else the next patch), beta the commits since the tag', () => {
  assert.equal(betaVersion({ lastTag: '0.1.2', notes: ['0.1.1', '0.1.2', '0.2.0'], commits: 4, manifest: '0.1.2' }), '0.2.0-beta.4');
  assert.equal(betaVersion({ lastTag: '0.1.2', notes: ['0.1.2'], commits: 1, manifest: '0.1.2' }), '0.1.3-beta.1');
  assert.equal(betaVersion({ lastTag: '', notes: [], commits: 9, manifest: '0.1.0' }), '0.1.0-beta.9');
});

test('release notes: newest first, titles dropped, relative links to GitHub at the tag', () => {
  const n = releaseNotes({ '0.1.2.md': '# T\n\n- a', '0.2.0.md': '# T\n- see [x](../../README.md#y)', 'notes.txt': 'x' }, 'https://g/r');
  assert.deepEqual(n.map((x) => x.version), ['0.2.0', '0.1.2']);
  assert.equal(n[1].md, '- a');
  assert.equal(n[0].md, '- see [x](https://g/r/blob/0.2.0/docs/release-notes/../../README.md#y)');
  assert.equal(n[0].url, 'https://g/r/blob/0.2.0/docs/release-notes/0.2.0.md');
});

test('the repo has release notes for the manifest version', () => {
  const v = JSON.parse(fs.readFileSync(new URL('../src/manifest.json', import.meta.url), 'utf8')).version;
  assert.ok(fs.existsSync(new URL(`../docs/release-notes/${v}.md`, import.meta.url)));
});

const LIVE = { preview: false, firstRunDone: true, rulesFrom: 'own', taskTag: '#task' };

test('What\'s new opens once after an update, and not again; a fresh install shows nothing', async () => {
  const app = makeApp({});
  const p = await loadPlugin(app, { ...LIVE, notesSeen: '0.0.1' });
  assert.equal((app.modals || []).length, 1, 'opened after the update');
  assert.ok(p.settings.notesSeen && p.settings.notesSeen !== '0.0.1', 'the installed version is remembered');
  await loadPlugin(app, { ...p.data });
  assert.equal(app.modals.length, 1, 'not again');
  const fresh = makeApp({});
  const f = await loadPlugin(fresh, {});
  assert.equal((fresh.modals || []).length, 0, 'fresh install');
  assert.ok(f.settings.notesSeen);
  const old = makeApp({});
  await loadPlugin(old, { ...LIVE }); // installed before What's new existed: an update
  assert.equal(old.modals.length, 1);
});
