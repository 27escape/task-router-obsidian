// The sample vault's daily note routes as its README says (keeps the sample vault honest).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { loadCore } from './load.mjs';

const C = loadCore(['buildRoutes', 'planNote']);
const V = new URL('../sample vault/', import.meta.url);
const read = (p) => fs.readFileSync(new URL(p, V), 'utf8');
const prop = (text) => {
  const m = text.match(/^---\ntaskrouter: (.*)\n---/);
  if (!m) return undefined;
  return m[1].startsWith('[') ? JSON.parse(m[1].replace(/([\w-]+)/g, (w) => (/^\d+$/.test(w) ? w : `"${w}"`)).replace(/""""/g, '""')) : m[1];
};

test('sample vault: routes, clash, bad values, and what the daily note moves', () => {
  const notes = ['Customers/Acme Widgets.md', 'Customers/Globex.md', 'Customers/Northwind Traders.md', 'Customers/Contoso.md', 'Bad values.md'];
  const r = C.buildRoutes(notes.map((p) => ({ path: p, value: prop(read(p)) })));
  assert.deepEqual([...r.clashes.keys()], ['globex']);
  assert.equal(r.bad.length, 2);
  const p = C.planNote(read('Daily/2026-12-08.md'), { path: 'Daily/2026-12-08.md', routes: r.routes, claims: r.claims, rules: { taskTag: '#task', fromTasks: false } });
  const moved = p.moves.map((m) => `${m.line.trim().split(' #')[0]} → ${m.tag}`);
  assert.deepEqual([...moved], [
    '- [ ] Chase the licence renewal → acme',
    '- [ ] Plan the server move → acme-infra',
    '- [ ] Order the spare parts → acme',
    '> - [ ] Email Alex the minutes → northwind',
    '- [x] Sent the Contoso welcome pack → contoso',
    '- [ ] Review the Contoso contract → contoso',
    '1. [ ] Numbered: call Jordan Lee → contoso',
  ]);
  assert.equal(p.ambiguous.length, 1);
});
