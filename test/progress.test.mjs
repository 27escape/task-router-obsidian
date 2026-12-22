// Progress beside a "->" link (docs/spec.md 16.7): the figure, where it goes, and where it comes from.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadCore } from './load.mjs';
import { makeApp, loadPlugin } from './fake-obsidian.mjs';

const C = loadCore(['progressText', 'checkboxProgress', 'followLinkEnd']);

test('the progress property as shown: a number, a percentage or a fraction; anything else nothing', () => {
  assert.equal(C.progressText(60), '60%');
  assert.equal(C.progressText('62.5%'), '63%');
  assert.equal(C.progressText(' 3 / 5 '), '3/5');
  assert.equal(C.progressText(['40']), '40%');
  for (const v of [null, '', 'half', 140, -1, '6/5', '3/0', true]) assert.equal(C.progressText(v), '', String(v));
});

test('checkboxes counted: done of all but cancelled', () => {
  assert.equal(C.checkboxProgress([' ', 'x', 'X', '/', '-']), '2/4');
  assert.equal(C.checkboxProgress(['-']), '');
  assert.equal(C.checkboxProgress([]), '');
});

test('the figure goes straight after the followed link', () => {
  const l = '- [ ] Agree terms #task -> [[Globex renewal|the renewal]] see [[Contoso]]';
  assert.equal(l.slice(0, C.followLinkEnd(l)), '- [ ] Agree terms #task -> [[Globex renewal|the renewal]]');
  assert.equal(C.followLinkEnd('- [ ] No arrow [[Globex renewal]] #task'), -1);
});

test('progressFor: the property first, else the note\'s checkboxes; off, nothing', async () => {
  const app = makeApp({
    'Globex renewal.md': '---\nstatus: inprogress\nprogress: 40%\n---\n- [x] a\n- [ ] b\n',
    'Contoso pricing.md': '# Contoso pricing\n- [x] a\n- [ ] b\n- [-] c\n',
    'Plain.md': '# Nothing to count\n',
  });
  const plugin = await loadPlugin(app, { firstRunDone: true, preview: false });
  assert.equal(plugin.progressFor('Globex renewal.md'), '40%');
  assert.equal(plugin.progressFor('Contoso pricing.md'), '1/2');
  assert.equal(plugin.progressFor('Plain.md'), '');
  plugin.settings.progressCount = false;
  assert.equal(plugin.progressFor('Contoso pricing.md'), '');
  plugin.settings.progressProperty = 'done_pct';
  assert.equal(plugin.progressFor('Globex renewal.md'), '', 'another property name');
  plugin.settings.showProgress = false;
  plugin.settings.progressProperty = 'progress';
  assert.equal(plugin.progressFor('Globex renewal.md'), '');
});
