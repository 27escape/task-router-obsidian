// Tasks that follow their linked note's status (docs/spec.md section 16): the pure logic, then the built plugin.
// Run node tools/build.mjs first (the release script and CI do).
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadCore } from './load.mjs';
import { makeApp, loadPlugin } from './fake-obsidian.mjs';

const C = loadCore(['followLink', 'parseStatusMap', 'setCheckbox', 'followTasks', 'followUpdate', 'statusChanges', 'normStatus', 'TR_STATUS_MAP_DEFAULT', 'statusMapRows', 'formatStatusMap']);
const plain = (x) => JSON.parse(JSON.stringify(x)); // objects made in the sandbox, compared here
const TASK = { taskTag: '#task', fromTasks: false };
const NOTES = { 'Globex renewal': 'Projects/Globex renewal.md', 'Contoso pricing': 'Research/Contoso pricing.md' };
const ctx = { rules: TASK, resolve: (lp) => NOTES[lp] || null };

test('followLink: only the first link straight after the arrow counts', () => {
  assert.equal(C.followLink('- [ ] Agree terms #task -> [[Globex renewal]] see [[Contoso pricing]]').linkpath, 'Globex renewal');
  assert.equal(C.followLink('- [ ] Agree terms #task → [[Globex renewal|the renewal]]').linkpath, 'Globex renewal');
  assert.equal(C.followLink('- [ ] Agree terms #task ->[[Globex renewal#Next steps]]').linkpath, 'Globex renewal');
  assert.equal(C.followLink('- [ ] Agree terms #task -> [the renewal](Projects/Globex%20renewal.md)').linkpath, 'Projects/Globex renewal.md');
  assert.equal(C.followLink('- [ ] See [[Contoso pricing]] #task'), null, 'no arrow: an ordinary link');
  assert.equal(C.followLink('- [ ] Agree terms #task -> later [[Globex renewal]]'), null, 'the link must follow the arrow');
  assert.equal(C.followLink('- [ ] Agree terms #task `-> [[Globex renewal]]`'), null, 'inline code');
  assert.equal(C.followLink('Agree terms -> [[Globex renewal]]'), null, 'not a task line');
});

test('parseStatusMap: the default, lists, case, and lines that cannot be read', () => {
  const d = C.parseStatusMap(C.TR_STATUS_MAP_DEFAULT);
  assert.deepEqual(plain(Object.fromEntries(d.map)), { init: ' ', created: ' ', draft: ' ', inprogress: '/', paused: '~', waiting: '~', done: 'x', cancelled: '-' });
  assert.deepEqual(plain(d.bad), []);
  const m = C.parseStatusMap('In Progress: [/]\nnonsense\nDone: x\n\nblocked: [!]');
  assert.deepEqual(plain(Object.fromEntries(m.map)), { 'in progress': '/', blocked: '!' });
  assert.deepEqual([...m.bad], [2, 3]);
  assert.equal(C.normStatus([' Done ', 'x']), 'done');
});

test('setCheckbox keeps the indent, marker and callout', () => {
  assert.equal(C.setCheckbox('  * [ ] Call Sam #task', '/'), '  * [/] Call Sam #task');
  assert.equal(C.setCheckbox('> 1. [x] Call Sam', ' '), '> 1. [ ] Call Sam');
  assert.equal(C.setCheckbox('Not a task [ ] here', 'x'), 'Not a task [ ] here');
});

test('followUpdate changes only tasks following that note, with the task tag, outside code', () => {
  const text = [
    '- [ ] Agree terms #task -> [[Globex renewal]]',
    '  - [ ] Subtask #task -> [[Globex renewal]]',
    '- [ ] No task tag -> [[Globex renewal]]',
    '- [ ] Other note #task -> [[Contoso pricing]]',
    '```',
    '- [ ] In code #task -> [[Globex renewal]]',
    '```',
    '- [/] Already there #task -> [[Globex renewal]]',
  ].join('\n');
  assert.equal(C.followTasks(text, ctx).length, 4);
  const r = C.followUpdate(text, 'Projects/Globex renewal.md', '/', ctx);
  assert.equal(r.changed, 2);
  assert.match(r.text, /^- \[\/\] Agree terms/);
  assert.match(r.text, /\n {2}- \[\/\] Subtask/);
  assert.match(r.text, /- \[ \] No task tag/);
  assert.match(r.text, /- \[ \] Other note/);
  assert.match(r.text, /- \[ \] In code/);
  assert.equal(C.followUpdate(r.text, 'Projects/Globex renewal.md', '/', ctx).text, r.text, 'nothing to do: the same text');
});

test('statusChanges: only notes seen before whose status differs', () => {
  const before = new Map([['A.md', 'draft'], ['B.md', 'done']]);
  const after = new Map([['A.md', 'inprogress'], ['B.md', 'done'], ['C.md', 'draft']]);
  assert.deepEqual(plain(C.statusChanges(before, after).map((c) => `${c.path} ${c.from}→${c.to}`)), ['A.md draft→inprogress']);
});

// ---- the built plugin ----

const LIVE = { preview: false, firstRunDone: true, rulesFrom: 'own', taskTag: '#task', follow: true };
const project = (status) => `---\nstatus: ${status}\n---\n# Globex renewal\n`;

async function start(notes, data = LIVE) {
  const app = makeApp(notes);
  const plugin = await loadPlugin(app, { ...data });
  await plugin.becomeReady();
  return { app, plugin, text: (p) => app.vault.files.get(p) };
}

/** As if someone changed the note's status in the note itself, on this device. */
async function setStatus(app, plugin, path, status) {
  app.vault.files.set(path, app.vault.files.get(path).replace(/status: \w+/, `status: ${status}`));
  plugin.typedAt.set(path, Date.now());
  await plugin.statusChanged(app.vault.getAbstractFileByPath(path));
}

test('a status change sets every task following the note, in every note; a plain link is left alone', async () => {
  const { app, plugin, text } = await start({
    'Globex renewal.md': project('draft'),
    'W50.md': '- [ ] Agree terms #task -> [[Globex renewal]]\n- [ ] Mention [[Globex renewal]] #task\n',
    'Meeting.md': '- [ ] Send the draft #task -> [[Globex renewal]]\n',
  });
  await setStatus(app, plugin, 'Globex renewal.md', 'inprogress');
  assert.equal(text('W50.md'), '- [/] Agree terms #task -> [[Globex renewal]]\n- [ ] Mention [[Globex renewal]] #task\n');
  assert.equal(text('Meeting.md'), '- [/] Send the draft #task -> [[Globex renewal]]\n');
  assert.match(app.notices.at(-1), /2 tasks following Globex renewal set to \[\/\] \(inprogress\)/);
  await setStatus(app, plugin, 'Globex renewal.md', 'done');
  assert.match(text('W50.md'), /^- \[x\] Agree terms/);
  await setStatus(app, plugin, 'Globex renewal.md', 'inprogress');
  assert.match(text('W50.md'), /^- \[\/\] Agree terms/, 'reopened: back to in progress');
});

test('a task ticked by hand stays as set until the status next changes; an unknown status changes nothing', async () => {
  const { app, plugin, text } = await start({ 'Globex renewal.md': project('inprogress'), 'W50.md': '- [x] Agree terms #task -> [[Globex renewal]]\n' });
  await plugin.statusChanged(app.vault.getAbstractFileByPath('Globex renewal.md')); // re-read, same status
  assert.match(text('W50.md'), /^- \[x\]/);
  await setStatus(app, plugin, 'Globex renewal.md', 'blocked');
  assert.match(text('W50.md'), /^- \[x\]/, 'blocked is not in the map');
  await setStatus(app, plugin, 'Globex renewal.md', 'paused');
  assert.match(text('W50.md'), /^- \[~\]/);
});

test('switched off, in preview mode, or a change from elsewhere on an ordinary device: no task changes', async () => {
  const notes = { 'Globex renewal.md': project('draft'), 'W50.md': '- [ ] Agree terms #task -> [[Globex renewal]]\n' };
  const off = await start(notes, { ...LIVE, follow: false });
  await setStatus(off.app, off.plugin, 'Globex renewal.md', 'done');
  assert.match(off.text('W50.md'), /^- \[ \]/, 'off');
  const pv = await start(notes, { ...LIVE, preview: true });
  await setStatus(pv.app, pv.plugin, 'Globex renewal.md', 'done');
  assert.match(pv.text('W50.md'), /^- \[ \]/, 'preview');
  assert.match(pv.app.notices.at(-1), /would be set \(preview mode is on\)/);
  const away = await start(notes);
  away.app.vault.files.set('Globex renewal.md', project('done'));
  await away.plugin.statusChanged(away.app.vault.getAbstractFileByPath('Globex renewal.md')); // by sync: not typed here
  assert.match(away.text('W50.md'), /^- \[ \]/, 'ordinary device: left for the device it changed on');
  away.app.workspace.open('Globex renewal.md'); // open here: changed in its Properties panel
  away.app.vault.files.set('Globex renewal.md', project('paused'));
  await away.plugin.statusChanged(away.app.vault.getAbstractFileByPath('Globex renewal.md'));
  assert.match(away.text('W50.md'), /^- \[~\]/, 'note open here: followed');
  away.app.workspace.close('Globex renewal.md');
  away.app.vault.files.set('Globex renewal.md', project('inprogress'));
  await away.plugin.makePrimary();
  await away.plugin.statusChanged(away.app.vault.getAbstractFileByPath('Globex renewal.md'));
  assert.match(away.text('W50.md'), /^- \[\/\]/, 'primary device: followed');
});

test('the primary device follows what changed while it was not running; the first start-up only remembers', async () => {
  const app = makeApp({ 'Globex renewal.md': project('draft'), 'W50.md': '- [ ] Agree terms #task -> [[Globex renewal]]\n' });
  const first = await loadPlugin(app, { ...LIVE });
  await first.makePrimary();
  await first.becomeReady();
  assert.deepEqual(plain(app.local['task-router-statuses']), { 'Globex renewal.md': 'draft' });
  app.vault.files.set('Globex renewal.md', project('done')); // changed while Obsidian was closed
  const again = await loadPlugin(app, { ...first.data });
  await again.becomeReady();
  assert.match(app.vault.files.get('W50.md'), /^- \[x\] Agree terms/);
});

test('a task just typed with an empty checkbox takes the note\'s status; one typed as done is left; the cursor waits', async () => {
  const { app, plugin, text } = await start({ 'Globex renewal.md': project('inprogress'), 'W50.md': '# Week 50\n' });
  const ed = app.workspace.open('W50.md');
  await new Promise((r) => setTimeout(r, 0));
  ed.type('# Week 50\n- [ ] Agree terms #task -> [[Globex renewal]]\n- [x] Sent the pack #task -> [[Globex renewal]]\n');
  ed.cursor = { line: 1, ch: 10 };
  for (const d of plugin.dirty.values()) d.at = 0;
  await plugin.checkDirty();
  assert.match(text('W50.md'), /\n- \[ \] Agree terms/, 'cursor on it: waits');
  ed.cursor = { line: 3, ch: 0 };
  for (const d of plugin.dirty.values()) d.at = 0;
  await plugin.checkDirty();
  assert.equal(text('W50.md'), '# Week 50\n- [/] Agree terms #task -> [[Globex renewal]]\n- [x] Sent the pack #task -> [[Globex renewal]]\n');
});

test('"Bring tasks in this note up to date" sets hand-set tasks too', async () => {
  const { app, plugin, text } = await start({ 'Globex renewal.md': project('done'), 'W50.md': '- [/] Agree terms #task -> [[Globex renewal]]\n- [ ] Plain #task\n' });
  await plugin.followNoteNow(app.vault.getAbstractFileByPath('W50.md'));
  assert.equal(text('W50.md'), '- [x] Agree terms #task -> [[Globex renewal]]\n- [ ] Plain #task\n');
  assert.match(app.notices.at(-1), /1 task brought up to date/);
});

test('a routed task with a follow link still moves, and keeps following from its new note', async () => {
  const { app, plugin, text } = await start({ 'Acme Widgets.md': '---\ntaskrouter: acme\n---\n', 'Globex renewal.md': project('draft'), 'N.md': '' });
  const ed = app.workspace.open('N.md');
  await new Promise((r) => setTimeout(r, 0));
  ed.type('- [ ] Agree terms #task #acme -> [[Globex renewal]]\n');
  for (let n = 0; n < 3; n++) {
    for (const d of plugin.dirty.values()) d.at = 0;
    await plugin.checkDirty();
    await plugin.moveChain;
  }
  assert.match(text('N.md'), /↪/);
  assert.match(text('Acme Widgets.md'), /- \[ \] Agree terms #task #acme -> \[\[Globex renewal\]\]/);
  await setStatus(app, plugin, 'Globex renewal.md', 'inprogress');
  assert.match(text('Acme Widgets.md'), /- \[\/\] Agree terms/);
});

test('the status map as rows and back: one row per status, statuses with the same checkbox share a line', () => {
  const rows = C.statusMapRows(C.TR_STATUS_MAP_DEFAULT);
  assert.deepEqual(plain(rows.map((r) => `${r.status} ${r.c}`)), ['init  ', 'created  ', 'draft  ', 'inprogress /', 'paused ~', 'waiting ~', 'done x', 'cancelled -']);
  assert.equal(C.formatStatusMap(rows), C.TR_STATUS_MAP_DEFAULT);
  assert.equal(C.formatStatusMap([{ status: ' Review ', c: '?' }, { status: 'done', c: 'x' }, { status: 'review', c: '!' }, { status: '', c: 'x' }]), 'review: [?]\ndone: [x]');
});
