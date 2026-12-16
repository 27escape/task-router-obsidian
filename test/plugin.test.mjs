// The whole plugin, built, against a pretend Obsidian (test/fake-obsidian.mjs): timing, cursor, devices, preview,
// moves, undo, clashes and task rules. Run node tools/build.mjs first (the release script and CI do).
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeApp, loadPlugin } from './fake-obsidian.mjs';

const ACME = '---\ntaskrouter: acme\n---\n# Acme Widgets\n';
const LIVE = { preview: false, firstRunDone: true, rulesFrom: 'own', taskTag: '#task' };

async function start(notes, data = LIVE) {
  const app = makeApp(notes);
  const plugin = await loadPlugin(app, { ...data });
  await plugin.becomeReady(); // the start-up pause, skipped
  return { app, plugin, text: (p) => app.vault.files.get(p) };
}

/** As if the quiet time has passed: check every dirty note (twice: a task moves when it reads the same twice). */
async function settle(plugin, times = 2) {
  for (let n = 0; n < times; n++) {
    for (const d of plugin.dirty.values()) d.at = 0;
    await plugin.checkDirty();
    await plugin.moveChain;
  }
}

test('a task typed in an open note moves after the quiet time, once its line is stable', async () => {
  const { app, plugin, text } = await start({ 'Acme Widgets.md': ACME, '2026-W50.md': '# Week 50\n' });
  const ed = app.workspace.open('2026-W50.md');
  await new Promise((r) => setTimeout(r, 0)); // the baseline is read
  ed.type('# Week 50\n- [ ] Chase the licence renewal #task #acme 📅 2026-12-12\n');
  await settle(plugin, 1);
  assert.equal(text('2026-W50.md'), '# Week 50\n- [ ] Chase the licence renewal #task #acme 📅 2026-12-12\n', 'first sighting: waits');
  await settle(plugin, 1);
  const id = text('Acme Widgets.md').match(/\^(tr-\w+)/)[1];
  assert.equal(text('2026-W50.md'), `# Week 50\n- ↪ [[Acme Widgets#^${id}|Chase the licence renewal]]\n`);
  assert.equal(text('Acme Widgets.md'), `${ACME}\n## Tasks\n\n- [ ] Chase the licence renewal #task #acme (from [[2026-W50]]) ➕ 2026-12-08 📅 2026-12-12 ^${id}\n`);
  assert.equal(plugin.log.moves.length, 1);
});

test('the cursor on the task holds it back; moving the cursor away lets it go', async () => {
  const { app, plugin, text } = await start({ 'Acme Widgets.md': ACME, 'Notes.md': '' });
  const ed = app.workspace.open('Notes.md');
  await new Promise((r) => setTimeout(r, 0));
  ed.type('- [ ] Order parts #task #acme\n  - two boxes\nmore\n');
  ed.cursor = { line: 1, ch: 3 }; // on the child line
  await settle(plugin, 3);
  assert.match(text('Notes.md'), /^- \[ \] Order parts/);
  ed.cursor = { line: 2, ch: 0 };
  await settle(plugin);
  assert.match(text('Notes.md'), /^- ↪ \[\[Acme Widgets#\^tr-\w+\|Order parts\]\]\nmore\n$/);
});

test('tasks already in a note when it was opened are not typed here: left alone, except on the primary device after sync', async () => {
  const notes = { 'Acme Widgets.md': ACME, 'Old.md': '- [ ] Old task #task #acme\n' };
  const a = await start(notes);
  const ed = a.app.workspace.open('Old.md');
  await new Promise((r) => setTimeout(r, 0));
  ed.type('- [ ] Old task #task #acme\nA new line of text\n');
  await settle(a.plugin);
  assert.match(a.text('Old.md'), /^- \[ \] Old task/, 'not typed here');
  // a change arriving by sync (not just after typing in the note): an ordinary device leaves it, the primary routes it
  a.plugin.typedAt.clear();
  a.app.vault.syncWrite('Old.md', '- [ ] Old task #task #acme\n- [ ] Synced task #task #acme\n');
  await new Promise((r) => setTimeout(r, 0));
  await settle(a.plugin);
  assert.match(a.text('Old.md'), /Synced task #task/, 'ordinary device: left for the device it was typed on');
  await a.plugin.makePrimary();
  a.app.vault.syncWrite('Old.md', '- [ ] Old task #task #acme\n- [ ] Synced task #task #acme\n');
  await settle(a.plugin);
  assert.doesNotMatch(a.text('Old.md'), /\[ \]/, 'primary device: routed');
});

test('preview mode logs what would move and changes nothing', async () => {
  const { app, plugin, text } = await start({ 'Acme Widgets.md': ACME, 'N.md': '' }, { ...LIVE, preview: true });
  const ed = app.workspace.open('N.md');
  await new Promise((r) => setTimeout(r, 0));
  ed.type('- [ ] Call Sam #task #acme\n');
  await settle(plugin, 3);
  assert.equal(text('N.md'), '- [ ] Call Sam #task #acme\n');
  assert.equal(text('Acme Widgets.md'), ACME);
  assert.equal(plugin.log.moves.length, 1, 'logged once, not on every check');
  assert.equal(plugin.log.moves[0].preview, true);
});

test('undo puts the task back, and it does not move again until its line changes', async () => {
  const { app, plugin, text } = await start({ 'Acme Widgets.md': ACME, 'N.md': '' });
  const ed = app.workspace.open('N.md');
  await new Promise((r) => setTimeout(r, 0));
  ed.type('- [ ] Ring Alex #task #acme\n  - about the quote\n');
  await settle(plugin);
  assert.match(text('N.md'), /↪/);
  await plugin.undoLast();
  assert.equal(text('N.md'), '- [ ] Ring Alex #task #acme\n  - about the quote\n');
  assert.equal(text('Acme Widgets.md'), `${ACME}\n## Tasks\n\n`);
  ed.type(text('N.md') + 'x\n');
  await settle(plugin);
  assert.match(text('N.md'), /^- \[ \] Ring Alex/, 'skipped until edited');
  ed.type('- [ ] Ring Alex about the quote #task #acme\n');
  await settle(plugin);
  assert.match(text('N.md'), /↪/, 'its line changed: it moves again');
});

test('undo refuses when the moved task has been edited', async () => {
  const { app, plugin, text } = await start({ 'Acme Widgets.md': ACME, 'N.md': '' });
  const ed = app.workspace.open('N.md');
  await new Promise((r) => setTimeout(r, 0));
  ed.type('- [ ] Ring Alex #task #acme\n');
  await settle(plugin);
  app.vault.files.set('Acme Widgets.md', text('Acme Widgets.md').replace('Ring Alex', 'Ring Alex Morgan'));
  await plugin.undoLast();
  assert.match(app.notices.at(-1), /can't undo: the task in Acme Widgets has been edited/);
});

test('a clash stops that tag only, with a Notice when it appears and when it clears', async () => {
  const { app, plugin, text } = await start({ 'Acme Widgets.md': '---\ntaskrouter: [acme, globex]\n---\n', 'Globex.md': '---\ntaskrouter: globex\n---\n', 'N.md': '' });
  assert.match(app.notices.join('\n'), /#globex is claimed by Acme Widgets and Globex/);
  const ed = app.workspace.open('N.md');
  await new Promise((r) => setTimeout(r, 0));
  ed.type('- [ ] Joint review #task #globex\n- [ ] Order parts #task #acme\n');
  await settle(plugin);
  assert.match(text('N.md'), /^- \[ \] Joint review #task #globex\n- ↪/);
  assert.equal(plugin.problems().find((g) => g.kind === 'clash').items.length, 2);
  app.vault.files.set('Acme Widgets.md', '---\ntaskrouter: acme\n---\n');
  plugin.rebuildRoutes(true);
  assert.match(app.notices.at(-1), /#globex now routes to Globex/);
});

test('task rules from the Tasks plugin: its global filter and Dataview dates', async () => {
  const app = makeApp({ 'Acme Widgets.md': ACME, 'N.md': '' });
  app.plugins.enabledPlugins.add('obsidian-tasks-plugin');
  app.plugins.plugins['obsidian-tasks-plugin'] = {};
  app.vault.config.set('.obsidian/plugins/obsidian-tasks-plugin/data.json', JSON.stringify({ globalFilter: '#todo', taskFormat: 'dataview' }));
  const plugin = await loadPlugin(app, { preview: false, firstRunDone: false });
  await plugin.becomeReady();
  assert.equal(plugin.settings.rulesFrom, 'tasks', 'first run: Tasks rules when Tasks is on');
  assert.equal(plugin.settings.preview, true, 'first run: preview mode on');
  plugin.settings.preview = false;
  const ed = app.workspace.open('N.md');
  await new Promise((r) => setTimeout(r, 0));
  ed.type('- [ ] Not a task #task #acme\n- [ ] Real one #todo #acme\n');
  await settle(plugin);
  assert.match(app.vault.files.get('N.md'), /^- \[ \] Not a task/);
  assert.match(app.vault.files.get('Acme Widgets.md'), /- \[ \] Real one #todo #acme \(from \[\[N\]\]\) \[created:: 2026-12-08\] \^tr-/);
  // Tasks switched off: falls back to TaskRouter's own rules, with a Notice and a problem
  app.plugins.enabledPlugins.delete('obsidian-tasks-plugin');
  await plugin.rules.refresh();
  assert.match(app.notices.at(-1), /Tasks plugin is off/);
  assert.ok(plugin.problems().some((g) => g.kind === 'rules'));
});

test('a closed note moves straight away once closed; excluded folders never move', async () => {
  const { app, plugin, text } = await start({ 'Acme Widgets.md': ACME, 'N.md': '', 'Templates/T.md': '' }, { ...LIVE, excluded: ['Templates'] });
  const ed = app.workspace.open('N.md');
  await new Promise((r) => setTimeout(r, 0));
  ed.type('- [ ] Book room #task #acme\n');
  await plugin.checkDirty(); // too soon: the open-note quiet time
  assert.equal(plugin.lastSeen.size, 0);
  app.workspace.close('N.md');
  await plugin.checkDirty();
  await plugin.checkDirty();
  await plugin.moveChain;
  assert.match(text('N.md'), /↪/);
  const t = app.workspace.open('Templates/T.md');
  await new Promise((r) => setTimeout(r, 0));
  t.type('- [ ] Template task #task #acme\n');
  await settle(plugin);
  assert.equal(text('Templates/T.md'), '- [ ] Template task #task #acme\n');
});

test('the commands work straight after start-up, before the start-up pause and without Obsidian\'s index signal', async () => {
  const app = makeApp({ 'Acme Widgets.md': ACME, 'Daily.md': '- [ ] Already here #task #acme\n' });
  const plugin = await loadPlugin(app, { ...LIVE }); // becomeReady not called: still in the start-up pause
  assert.equal(plugin.ready, false);
  assert.ok(plugin.routes.routes.has('acme'), 'routes built at start-up');
  app.workspace.open('Daily.md').cursor = { line: 1, ch: 0 }; // not on the task
  await plugin.routeNoteNow(app.vault.getAbstractFileByPath('Daily.md'));
  assert.match(app.vault.files.get('Daily.md'), /^- ↪ \[\[Acme Widgets#\^tr-/);
  assert.match(app.notices.at(-1), /1 task moved/, app.notices.join(' / '));
});

test('excluded folders saved as "a, b" in one entry (the old text box) are split when loaded; a real folder with a comma is kept', async () => {
  const app = makeApp({ 'Acme Widgets.md': ACME, '4.Archive/Old.md': '' });
  app.vault.folders.add('Notes, old');
  const plugin = await loadPlugin(app, { ...LIVE, excluded: ['2.Resources/templates, 4.Archive', '/Notes, old/', 'Extra\nMore/'] });
  assert.deepEqual([...plugin.settings.excluded], ['2.Resources/templates', '4.Archive', 'Notes, old', 'Extra', 'More']);
  assert.deepEqual([...plugin.data.excluded], [...plugin.settings.excluded], 'saved');
  assert.ok(plugin.isExcluded('4.Archive/Old.md'));
  assert.ok(!plugin.isExcluded('4.Archived/Old.md'));
});

test('a folder already excluded, or inside one, is recognised (the settings page says so instead of redrawing)', async () => {
  const plugin = await loadPlugin(makeApp({}), { ...LIVE, excluded: ['2.Resources/templates', '4.Archive'] });
  assert.equal(plugin.coveringFolder('2.Resources/templates'), '2.Resources/templates');
  assert.equal(plugin.coveringFolder('4.Archive/2025'), '4.Archive');
  assert.equal(plugin.coveringFolder('/4.Archived/'), '');
  assert.equal(plugin.coveringFolder('2.Resources'), '');
});

test('a note that claims the task tag is listed as a problem, and its tag does not route', async () => {
  const { app, plugin, text } = await start({ 'Todo.md': '---\ntaskrouter: [task, todo]\n---\n', 'N.md': '' });
  const g = plugin.problems().find((x) => x.kind === 'tasktag');
  assert.equal(g.items.length, 1);
  assert.match(g.items[0].text, /Todo claims #task/);
  const ed = app.workspace.open('N.md');
  await new Promise((r) => setTimeout(r, 0));
  ed.type('- [ ] Plain task #task\n');
  await settle(plugin);
  assert.equal(text('N.md'), '- [ ] Plain task #task\n');
});
