// The settings page and its windows, built against a pretend Obsidian UI: every row, every button, nothing thrown,
// and nothing redraws the page (the page is built once; changes happen in place or in a window).
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeApp, loadPlugin } from './fake-obsidian.mjs';

/** A pretend element: remembers its text, classes and listeners. */
function el() {
  const e = {
    text: '',
    classes: new Set(),
    on: {},
    value: '',
    children: [],
    setText(t) {
      e.text = t;
    },
    addClass(...c) {
      c.forEach((x) => e.classes.add(x));
    },
    toggleClass(c, on) {
      if (on) e.classes.add(c);
      else e.classes.delete(c);
    },
    hasClass: (c) => e.classes.has(c),
    empty() {
      e.children = [];
      e.emptied = (e.emptied || 0) + 1;
    },
    addEventListener(t, cb) {
      (e.on[t] = e.on[t] || []).push(cb);
    },
    focus() {},
    createEl(tag, o = {}) {
      const c = el();
      if (o.text) c.text = o.text;
      e.children.push(c);
      return c;
    },
  };
  e.createDiv = (cls) => e.createEl('div', { cls });
  e.createSpan = (o) => e.createEl('span', o);
  return e;
}

/** A pretend component (toggle, text, drop-down, button): chainable, remembers its value and handlers. */
function comp() {
  const c = { inputEl: el(), buttonEl: el(), options: [] };
  const self = new Proxy(c, {
    get(t, k) {
      if (k in t) return t[k];
      if (k === 'setValue') return (v) => ((t.value = v), self);
      if (k === 'getValue') return () => t.value;
      if (k === 'onChange') return (fn) => ((t.change = fn), self);
      if (k === 'onClick') return (fn) => ((t.click = fn), self);
      if (k === 'setButtonText') return (x) => ((t.text = x), t.buttonEl.setText(x), self);
      if (k === 'addOption') return (v) => (t.options.push(v), self);
      return () => self; // setPlaceholder, setCta, setIcon, setTooltip …
    },
  });
  return self;
}

const settings = []; // every Setting made, in order
class Setting {
  constructor(container) {
    this.settingEl = el();
    this.descEl = el();
    this.comps = [];
    this.container = container;
    settings.push(this);
  }
  setName(n) {
    this.name = n;
    return this;
  }
  setDesc(d) {
    this.desc = d;
    return this;
  }
  setHeading() {
    this.heading = true;
    return this;
  }
  setClass() {
    return this;
  }
}
for (const m of ['addToggle', 'addText', 'addDropdown', 'addButton', 'addExtraButton', 'addTextArea']) {
  Setting.prototype[m] = function (cb) {
    const c = comp();
    c.kind = m;
    this.comps.push(c);
    cb(c);
    return this;
  };
}
class PluginSettingTab {
  constructor(app) {
    this.app = app;
    this.containerEl = el();
  }
}

class ExtraButtonComponent {
  constructor(parent) {
    parent.children.push(this);
  }
  setIcon() {
    return this;
  }
  setTooltip() {
    return this;
  }
  onClick(fn) {
    this.click = fn;
    return this;
  }
}
class DropdownComponent {
  constructor(parent) {
    this.options = [];
    parent.children.push(this);
  }
  addOption(v) {
    this.options.push(v);
    return this;
  }
  setValue(v) {
    this.value = v;
    return this;
  }
  onChange(fn) {
    this.change = fn;
    return this;
  }
}

class Modal {
  constructor(app) {
    this.app = app;
    this.titleEl = el();
    this.contentEl = el();
  }
  open() {
    (this.app.modals = this.app.modals || []).push(this);
    this.onOpen();
  }
  close() {}
}

const find = (name) => settings.filter((s) => s.name === name).at(-1);
const LIVE = { preview: false, firstRunDone: true, rulesFrom: 'own', taskTag: '#task', excluded: ['Templates'] };

async function page(data = LIVE) {
  settings.length = 0;
  const app = makeApp({ 'Templates/T.md': '', 'Projects/P.md': '' });
  for (const f of ['Templates', 'Projects', 'Projects/Contoso']) app.vault.folders.add(f);
  const plugin = await loadPlugin(app, { ...data }, { Setting, PluginSettingTab, Modal, ExtraButtonComponent, DropdownComponent });
  const tab = plugin.settingTab;
  await tab.display();
  return { app, plugin, tab };
}

test('the page: general first, then headings in order; one line of description each', async () => {
  await page();
  assert.equal(settings[0].name, 'Preview mode');
  assert.deepEqual(settings.filter((s) => s.heading).map((s) => s.name), ['Task rules', 'Moved tasks', 'Where TaskRouter looks', 'Tasks that follow a note', 'Devices', 'Timing']);
  for (const s of settings) if (s.desc) assert.ok(String(s.desc).length <= 130, `${s.name}: ${s.desc}`);
});

test('excluded folders: Manage opens a window; adding and removing change the window and the summary, never the page', async () => {
  const { app, plugin, tab } = await page();
  const row = find('Excluded folders');
  assert.match(row.desc, /1 folder: Templates\./);
  const emptied = tab.containerEl.emptied;
  row.comps[0].click();
  const modal = app.modals.at(-1);
  await modal.add('Projects/');
  assert.deepEqual([...plugin.settings.excluded], ['Templates', 'Projects']);
  assert.equal(modal.listEl.children.length, 2, 'one row each, drawn as our own rows');
  assert.match(modal.msgEl.text, /Projects added/);
  assert.match(row.desc, /2 folders: Templates, Projects\./);
  await modal.add('Projects/Contoso');
  assert.match(modal.msgEl.text, /already excluded: it is inside Projects/);
  await modal.add('Nowhere');
  assert.match(modal.msgEl.text, /no folder called "Nowhere"/);
  assert.ok(modal.msgEl.classes.has('mod-warning'));
  assert.deepEqual(modal.suggest.getSuggestions('').map((f) => f.path), [], 'suggestions leave out excluded folders and the ones inside them');
  await modal.remove('Templates');
  assert.deepEqual(modal.suggest.getSuggestions('').map((f) => f.path), ['Templates'], 'removed: offered again');
  assert.deepEqual([...plugin.settings.excluded], ['Projects']);
  assert.match(row.desc, /1 folder: Projects\./);
  assert.equal(tab.containerEl.emptied, emptied, 'the page was not redrawn');
});

test('switches show and hide their settings in place', async () => {
  const { plugin, tab } = await page();
  const emptied = tab.containerEl.emptied;
  const prop = find('Status property');
  assert.ok(prop.settingEl.classes.has('task-router-hidden'), 'follow is off: hidden');
  await find('Follow linked notes’ status').comps[0].change(true);
  assert.ok(!prop.settingEl.classes.has('task-router-hidden'));
  assert.ok(!find('Status to checkbox').settingEl.classes.has('task-router-hidden'));
  assert.equal(plugin.settings.follow, true);
  const btn = find('Primary router').comps[0];
  await btn.click();
  assert.ok(plugin.isPrimary());
  assert.equal(btn.buttonEl.text, 'Stop being primary');
  assert.match(find('Primary router').desc, /\(this device\)/);
  assert.equal(tab.containerEl.emptied, emptied, 'the page was not redrawn');
});

test('status to checkbox: Edit opens a window; add, change, remove and back to the default', async () => {
  const { app, plugin } = await page({ ...LIVE, follow: true });
  const row = find('Status to checkbox');
  assert.match(row.desc, /8 statuses/);
  row.comps[0].click();
  const modal = app.modals.at(-1);
  await modal.add({ getValue: () => ' Review ', setValue() {} }, '?');
  assert.match(plugin.settings.statusMap, /review: \[\?\]$/);
  assert.match(row.desc, /9 statuses/);
  assert.equal(modal.listEl.children.length, 9);
  assert.ok(modal.listEl.children.every((r) => r.controlEl.children.some((c) => c instanceof DropdownComponent)), 'each row has its checkbox drop-down');
  await modal.add({ getValue: () => 'done', setValue() {} }, '!');
  assert.match(modal.msgEl.text, /already in the list/);
  const review = modal.rows.find((r) => r.status === 'review');
  modal.rows = modal.rows.filter((r) => r !== review);
  await modal.save('removed');
  assert.doesNotMatch(plugin.settings.statusMap, /review/);
  modal.rows = [];
  await modal.save();
  assert.equal(plugin.settings.statusMap, '');
});
