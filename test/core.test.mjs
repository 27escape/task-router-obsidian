// The routing logic (src/core), against the acceptance checks in docs/spec.md section 14.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadCore } from './load.mjs';

const C = loadCore([
  'splitLines', 'ignoredLines', 'parseTaskLine', 'childEnd', 'lineTags', 'hasTaskTag', 'normTag', 'buildRoutes', 'clashChanges',
  'splitBody', 'stubText', 'blockIdFor', 'movedLines', 'stubLine', 'createdToken', 'planNote',
  'addBlockId', 'insertTask', 'replaceWithStub', 'taskBlock', 'replaceRun', 'hasBlockId',
]);
const plain = (x) => JSON.parse(JSON.stringify(x, (k, v) => (Object.prototype.toString.call(v) === '[object Map]' ? Object.fromEntries(v) : v)));
const TASK = { taskTag: '#task', fromTasks: false };
const NONE = { taskTag: '', fromTasks: false };
const routesOf = (entries) => C.buildRoutes(entries);
const ACME = routesOf([{ path: 'Acme Widgets.md', value: 'acme' }]);
const plan = (text, rules = TASK, r = ACME, path = '2026-W50.md') => C.planNote(text, { path, routes: r.routes, claims: r.claims, rules });

/** Run a whole move on two texts, as src/plugin/move.js does. → { source, target } */
function move(source, target, { rules = TASK, r = ACME, path = '2026-W50.md', heading = 'Tasks' } = {}) {
  const m = plan(source, rules, r, path).moves[0];
  assert.ok(m, 'expected a move');
  const s1 = C.addBlockId(source, m.key, m.occurrence, m.id);
  const block = C.taskBlock(s1, m.id);
  const moved = C.movedLines(block, { backlink: '[[2026-W50]]', created: C.createdToken('2026-12-08', 'emoji'), id: m.id });
  const t = C.insertTask(target, moved, heading, m.id);
  const s2 = C.replaceWithStub(s1, m.id, (line) => C.stubLine(line, `[[Acme Widgets#^${m.id}|${C.stubText(C.parseTaskLine(line).body)}]]`, '↪'));
  return { source: s2, target: t, id: m.id };
}

test('1. a tagged task moves: stub left behind, task under ## Tasks with created date and link back', () => {
  const r = move('# Week 50\n\n- [ ] Chase the licence renewal #task #acme 📅 2026-12-12\n', '# Acme Widgets\n');
  assert.equal(r.source, `# Week 50\n\n- ↪ [[Acme Widgets#^${r.id}|Chase the licence renewal]]\n`);
  assert.equal(r.target, `# Acme Widgets\n\n## Tasks\n\n- [ ] Chase the licence renewal #task #acme (from [[2026-W50]]) ➕ 2026-12-08 📅 2026-12-12 ^${r.id}\n`);
  assert.match(r.id, /^tr-[0-9a-z]{6}$/);
});

test('2. a list of route tags, and values written with # or in capitals', () => {
  const r = routesOf([{ path: 'Acme Widgets.md', value: ['acme', 'Globex'] }, { path: 'Contoso.md', value: '#Contoso' }]);
  assert.deepEqual(plain(r.routes), { acme: 'Acme Widgets.md', globex: 'Acme Widgets.md', contoso: 'Contoso.md' });
  assert.equal(plan('- [ ] Call Sam #task #GLOBEX', TASK, r).moves[0].target, 'Acme Widgets.md');
  assert.equal(plan('- [ ] Call Sam #task #contoso', TASK, r).moves[0].target, 'Contoso.md');
});

test('3. a tag claimed twice is a clash: it does not route, other tags still do', () => {
  const r = routesOf([{ path: 'Acme Widgets.md', value: ['acme', 'globex'] }, { path: 'Globex.md', value: 'globex' }]);
  assert.deepEqual(plain(r.clashes), { globex: ['Acme Widgets.md', 'Globex.md'] });
  assert.equal(plan('- [ ] Joint review #task #globex', TASK, r).moves.length, 0);
  assert.equal(plan('- [ ] Order parts #task #acme', TASK, r).moves.length, 1);
  const fixed = routesOf([{ path: 'Acme Widgets.md', value: ['acme'] }, { path: 'Globex.md', value: 'globex' }]);
  assert.deepEqual(plain(C.clashChanges(r.clashes, fixed.clashes)), { appeared: [], cleared: ['globex'] });
  assert.deepEqual(plain(C.clashChanges(fixed.clashes, r.clashes)), { appeared: ['globex'], cleared: [] });
});

test('3b. values that cannot be read are reported', () => {
  const r = routesOf([{ path: 'a.md', value: 7 }, { path: 'b.md', value: [['x']] }, { path: 'c.md', value: ['', 'ok'] }, { path: 'd.md', value: null }, { path: 'e.md', value: 'two words' }]);
  assert.deepEqual(plain(r.bad.map((b) => b.path)), ['a.md', 'b.md', 'c.md', 'd.md', 'e.md']);
  assert.deepEqual(plain(r.routes), { ok: 'c.md' });
});

test('4. exact match only: a nested tag does not fall back to its parent', () => {
  assert.equal(plan('- [ ] Rack the server #task #acme/infra').moves.length, 0);
});

test('5. two route tags: does not move, listed as ambiguous', () => {
  const r = routesOf([{ path: 'Acme Widgets.md', value: 'acme' }, { path: 'Globex.md', value: 'globex' }]);
  const p = plan('- [ ] Joint review #task #acme #globex', TASK, r);
  assert.equal(p.moves.length, 0);
  assert.deepEqual(plain(p.ambiguous[0].tags), ['acme', 'globex']);
});

test('6. plain text, longer tags and inline code do not route', () => {
  for (const l of ['- [ ] Ring acme today #task', '- [ ] Old stuff #task #acme-old', '- [ ] More #task #acmeX', '- [ ] Write `#acme` docs #task']) {
    assert.equal(plan(l).moves.length, 0, l);
  }
  assert.deepEqual(plain(C.lineTags('Call (#acme) and #2026 and #a/b/ end')), ['acme', 'a/b']);
});

test('7. empty task tag: every checkbox counts; with #task only tagged ones', () => {
  assert.equal(plan('- [ ] Call Priya #acme', NONE).moves.length, 1);
  assert.equal(plan('- [ ] Call Priya #acme', TASK).moves.length, 0);
  assert.equal(plan('- [ ] Call Priya #task/work #acme', TASK).moves.length, 1, 'nested under the task tag');
  assert.equal(C.hasTaskTag('Call Priya #tasks', TASK), false);
  // the Tasks plugin's own rule: its filter appears in the text, as Tasks matches it
  assert.equal(C.hasTaskTag('Call Priya #tasks', { taskTag: '#task', fromTasks: true }), true);
  assert.equal(C.hasTaskTag('Call Priya TODO', { taskTag: 'TODO', fromTasks: true }), true);
});

test('8. every status moves: done, cancelled, custom', () => {
  for (const s of ['x', '-', '/', '!', '?']) assert.equal(plan(`- [${s}] Item #task #acme`).moves.length, 1, s);
});

test('9. child lines move with the task, indentation kept; a child route tag is ignored', () => {
  const src = '- [ ] Plan launch #task #acme\n  - [ ] Book room #task #globex\n    notes here\n\n- next\n';
  const r = move(src, '');
  assert.equal(r.source, `- ↪ [[Acme Widgets#^${r.id}|Plan launch]]\n\n- next\n`);
  assert.ok(r.target.includes(`- [ ] Plan launch #task #acme (from [[2026-W50]]) ➕ 2026-12-08 ^${r.id}\n  - [ ] Book room #task #globex\n    notes here\n`));
});

test('9b. an indented task: stub keeps its indentation, moved task starts at the margin', () => {
  const r = move('- Meeting\n  - [ ] Send minutes #task #acme\n    - draft first\n- After\n', '');
  assert.equal(r.source, `- Meeting\n  - ↪ [[Acme Widgets#^${r.id}|Send minutes]]\n- After\n`);
  assert.ok(r.target.includes(`- [ ] Send minutes #task #acme (from [[2026-W50]]) ➕ 2026-12-08 ^${r.id}\n  - draft first`));
});

test('10. a task in a callout: stub keeps ">", moved task loses it', () => {
  const r = move('> [!note] Call\n> - [ ] Email Jordan #task #acme\n>   - attach the quote\n', '');
  assert.equal(r.source, `> [!note] Call\n> - ↪ [[Acme Widgets#^${r.id}|Email Jordan]]\n`);
  assert.ok(r.target.includes(`- [ ] Email Jordan #task #acme (from [[2026-W50]]) ➕ 2026-12-08 ^${r.id}\n  - attach the quote`));
});

test('11. an existing block id is kept on the task and on the stub', () => {
  const r = move('- [ ] Renew domain #task #acme ^renew\n', '');
  assert.equal(r.id, 'renew');
  assert.equal(r.source, '- ↪ [[Acme Widgets#^renew|Renew domain]] ^renew\n');
  assert.ok(r.target.includes('➕ 2026-12-08 ^renew'));
});

test('12. the stub has no checkbox, tags or metadata; the task keeps every tag', () => {
  assert.equal(C.stubText('Chase #task #acme #urgent [priority:: high] 📅 2026-12-12 🔁 every week ^x'), 'Chase');
  assert.equal(C.stubText('#task #acme'), 'task');
  const r = move('1. [ ] Ring Alex #task #acme #urgent ⏫\n', '');
  assert.equal(r.source, `1. ↪ [[Acme Widgets#^${r.id}|Ring Alex]]\n`);
  assert.ok(r.target.includes(`- [ ] Ring Alex #task #acme #urgent (from [[2026-W50]]) ➕ 2026-12-08 ⏫ ^${r.id}`));
});

test('13. the link back goes before the metadata (Dataview fields too)', () => {
  const lines = C.movedLines(['- [ ] Review [due:: 2026-12-12] #x'], { backlink: '[[W50]]', created: C.createdToken('2026-12-08', 'dataview'), id: 'tr-a' });
  assert.equal(lines[0], '- [ ] Review (from [[W50]]) [created:: 2026-12-08] [due:: 2026-12-12] #x ^tr-a');
});

test('14. an existing created date is kept, not doubled', () => {
  for (const c of ['➕ 2026-01-02', '[created:: 2026-01-02]']) {
    const l = C.movedLines([`- [ ] Old ${c}`], { backlink: '', created: '➕ 2026-12-08', id: 'tr-a' })[0];
    assert.equal(l, `- [ ] Old ${c} ^tr-a`);
  }
});

test('15. where the task goes in the target note', () => {
  const t1 = ['- [ ] New ^tr-n'];
  assert.equal(C.insertTask('# Acme\n\nSome text.\n', t1, 'Tasks', 'tr-n'), '# Acme\n\nSome text.\n\n## Tasks\n\n- [ ] New ^tr-n\n');
  assert.equal(C.insertTask('## tasks \n- [ ] Older\n', t1, 'Tasks', 'tr-n'), '## tasks \n- [ ] New ^tr-n\n- [ ] Older\n');
  const withIntro = '## Tasks\nIntro text.\n\n```tasks\nnot done\n```\n\n- [ ] Older\n\n## Notes\n- a note\n';
  assert.equal(C.insertTask(withIntro, t1, 'Tasks', 'tr-n'), '## Tasks\nIntro text.\n\n```tasks\nnot done\n```\n\n- [ ] New ^tr-n\n- [ ] Older\n\n## Notes\n- a note\n');
  assert.equal(C.insertTask('## Tasks\n\n## Notes\n', t1, 'Tasks', 'tr-n'), '## Tasks\n\n- [ ] New ^tr-n\n\n## Notes\n');
  assert.equal(C.insertTask('', t1, 'Tasks', 'tr-n'), '## Tasks\n\n- [ ] New ^tr-n\n');
  assert.equal(C.insertTask('### Tasks\n', t1, 'Tasks', 'tr-n'), '### Tasks\n\n## Tasks\n\n- [ ] New ^tr-n\n', 'only a level-2 heading counts');
  assert.equal(C.insertTask('```\n## Tasks\n```\n', t1, 'Tasks', 'tr-n'), '```\n## Tasks\n```\n\n## Tasks\n\n- [ ] New ^tr-n\n', 'not a heading in code');
});

test('16. a task in its own target note stays put', () => {
  assert.equal(plan('- [ ] Here already #task #acme', TASK, ACME, 'Acme Widgets.md').moves.length, 0);
});

test('20. an interrupted move finishes without a second copy; two devices make the same id', () => {
  const source = '- [ ] Order parts #task #acme\n';
  const a = plan(source).moves[0];
  const b = plan(source).moves[0];
  assert.equal(a.id, b.id);
  const t1 = C.insertTask('', ['- [ ] Order parts ^' + a.id], 'Tasks', a.id);
  assert.equal(C.insertTask(t1, ['- [ ] Order parts ^' + a.id], 'Tasks', a.id), t1, 'already there: unchanged');
  // after step 1 the task has its id: the next pass picks the same id from the line
  const s1 = C.addBlockId(source, a.key, a.occurrence, a.id);
  assert.equal(plan(s1).moves[0].id, a.id);
  assert.equal(C.addBlockId(s1, a.key, a.occurrence, a.id), s1, 'line changed: nothing more to do');
});

test('20b. identical task lines in one note get different ids', () => {
  const p = plan('- [ ] Call #task #acme\n- [ ] Call #task #acme\n');
  assert.equal(p.moves.length, 2);
  assert.notEqual(p.moves[0].id, p.moves[1].id);
  const s1 = C.addBlockId('- [ ] Call #task #acme\n- [ ] Call #task #acme\n', p.moves[1].key, 1, p.moves[1].id);
  assert.equal(s1, `- [ ] Call #task #acme\n- [ ] Call #task #acme ^${p.moves[1].id}\n`);
});

test('ignored places: properties, code blocks, comments', () => {
  const text = ['---', 'tags: x', '- [ ] in props #task #acme', '---', '```', '- [ ] in code #task #acme', '```', '%%', '- [ ] in comment #task #acme', '%%', '<!--', '- [ ] html #task #acme', '-->', '> ```', '> - [ ] callout code #task #acme', '> ```', '- [ ] real #task #acme %% #globex %%'].join('\n');
  const p = plan(text);
  assert.equal(p.moves.length, 1);
  assert.equal(p.moves[0].i, 16);
});

test('undo: replaceRun puts lines back only if they are unchanged', () => {
  assert.equal(C.replaceRun('a\nstub\nb', ['stub'], ['- [ ] task', '  child']), 'a\n- [ ] task\n  child\nb');
  assert.equal(C.replaceRun('a\nstub edited\nb', ['stub'], ['x']), null);
});

test('parseTaskLine', () => {
  assert.deepEqual(plain(C.parseTaskLine('  * [/] Doing it  ')), { quote: '', indent: '  ', marker: '*', status: '/', body: 'Doing it' });
  assert.equal(C.parseTaskLine('- [ ]'), null);
  assert.equal(C.parseTaskLine('-[ ] x'), null);
  assert.equal(C.parseTaskLine('- [ ]x'), null);
});

test('the task tag, and tags under it, never route, whichever rules are used; a plain-text Tasks filter is not a tag', () => {
  const r = routesOf([{ path: 'Todo.md', value: ['task', 'task/work', 'todo'] }]);
  const tasks = { taskTag: '#task', fromTasks: true };
  assert.equal(plan('- [ ] Call Sam #task', tasks, r).moves.length, 0, 'Tasks rules: #task is not a route');
  assert.equal(plan('- [ ] Call Sam #task/work', tasks, r).moves.length, 0, 'nested under it: not a route either');
  assert.equal(plan('- [ ] Call Sam #task', TASK, r).moves.length, 0, 'our own rules: the same');
  assert.equal(plan('- [ ] Call Sam #task #todo', tasks, r).moves[0].target, 'Todo.md', 'another tag in the same note still routes');
  assert.equal(plan('- [ ] Call Sam #task #todo', tasks, r).ambiguous.length, 0, 'the task tag does not make it ambiguous');
  const text = { taskTag: 'TODO', fromTasks: true };
  assert.equal(plan('- [ ] TODO Call Sam #todo', text, r).moves[0].target, 'Todo.md', 'a plain-text filter leaves #todo free to route');
});
