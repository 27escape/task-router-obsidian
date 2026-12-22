// A small stand-in for Obsidian, enough to run the built plugin (dist/task-router/main.js) end to end:
// an in-memory vault, a metadata cache reading the taskrouter property, editors with a cursor, and events.
import fs from 'node:fs';
import vm from 'node:vm';

export class TFile {
  constructor(path) {
    this.path = path;
    this.extension = path.split('.').pop();
    this.basename = path.split('/').pop().replace(/\.md$/, '');
  }
}

export class TFolder {
  constructor(path) {
    this.path = path;
  }
}

class Events {
  constructor() {
    this.h = {};
  }
  on(name, cb) {
    (this.h[name] = this.h[name] || []).push(cb);
    return { name, cb };
  }
  trigger(name, ...a) {
    for (const cb of this.h[name] || []) cb(...a);
  }
}

/** The taskrouter property from a note's text: "taskrouter: x" or "taskrouter: [a, b]" in the properties block. */
function frontmatter(text) {
  const m = String(text).match(/^---\n([\s\S]*?)\n---/);
  if (!m) return null;
  const fm = {};
  for (const l of m[1].split('\n')) {
    const kv = l.match(/^(\w+):\s*(.*)$/);
    if (!kv) continue;
    const v = kv[2].trim();
    fm[kv[1]] = v.startsWith('[') ? v.slice(1, -1).split(',').map((x) => x.trim().replace(/^["']|["']$/g, '')).filter((x) => x !== '') : v.replace(/^["']|["']$/g, '');
  }
  return fm;
}

class Editor {
  constructor(app, file) {
    this.app = app;
    this.file = file;
    this.cursor = { line: 0, ch: 0 };
  }
  getValue() {
    return this.app.vault.files.get(this.file.path);
  }
  offsetToPos(o) {
    const before = this.getValue().slice(0, o).split('\n');
    return { line: before.length - 1, ch: before[before.length - 1].length };
  }
  posToOffset(p) {
    const lines = this.getValue().split('\n');
    return lines.slice(0, p.line).reduce((n, l) => n + l.length + 1, 0) + p.ch;
  }
  replaceRange(text, from, to) {
    const v = this.getValue();
    this.app.vault.files.set(this.file.path, v.slice(0, this.posToOffset(from)) + text + v.slice(this.posToOffset(to)));
    this.app.workspace.trigger('editor-change', this, { file: this.file });
  }
  listSelections() {
    return [{ anchor: this.cursor, head: this.cursor }];
  }
  /** Someone typing: the note's new text, then the editor's change event. */
  type(text) {
    this.app.vault.files.set(this.file.path, text);
    this.cursor = { line: text.split('\n').length - 1, ch: 0 }; // the cursor ends where the typing ended
    this.app.workspace.trigger('editor-change', this, { file: this.file });
  }
}

export function makeApp(notes = {}) {
  const app = { notices: [], local: {} };
  const vault = new Events();
  vault.files = new Map(Object.entries(notes));
  vault.tfiles = new Map();
  vault.configDir = '.obsidian';
  const tf = (p) => vault.tfiles.get(p) || (vault.tfiles.set(p, new TFile(p)), vault.tfiles.get(p));
  vault.folders = new Set(); // folder paths, for tests that need them
  vault.getAbstractFileByPath = (p) => (vault.files.has(p) ? tf(p) : vault.folders.has(p) ? new TFolder(p) : null);
  vault.getAllLoadedFiles = () => [...vault.folders].map((p) => new TFolder(p));
  vault.getMarkdownFiles = () => [...vault.files.keys()].filter((p) => p.endsWith('.md')).map(tf);
  vault.read = async (f) => vault.files.get(f.path);
  vault.cachedRead = vault.read;
  vault.process = async (f, fn) => {
    const next = fn(vault.files.get(f.path));
    vault.files.set(f.path, next);
    vault.trigger('modify', f);
    return next;
  };
  const config = new Map();
  vault.adapter = { exists: async (p) => config.has(p), read: async (p) => config.get(p), write: async (p, t) => void config.set(p, t) };
  vault.config = config;
  /** A change arriving from elsewhere (sync, another plugin). */
  vault.syncWrite = (p, text) => {
    vault.files.set(p, text);
    vault.trigger('modify', tf(p));
  };
  app.vault = vault;

  const mc = new Events();
  // properties, and the checkboxes as Obsidian lists them (listItems with a task character)
  mc.getFileCache = (f) => {
    const text = String(vault.files.get(f.path) || '');
    const listItems = [...text.matchAll(/^[ \t>]*(?:[-*+]|\d+[.)]) \[(.)\] /gm)].map((m) => ({ task: m[1] }));
    return { frontmatter: frontmatter(text), listItems };
  };
  // links: [[Name]] or [[Name|alias]] resolves to the note whose path or base name is Name
  mc.getFirstLinkpathDest = (lp) => {
    const paths = [...vault.files.keys()];
    const p = paths.find((x) => x === lp || x === `${lp}.md`) || paths.find((x) => x.split('/').pop() === `${lp.split('/').pop()}.md`);
    return p ? tf(p) : null;
  };
  Object.defineProperty(mc, 'resolvedLinks', {
    get: () => {
      const out = {};
      for (const [p, text] of vault.files) {
        const to = {};
        for (const m of String(text).matchAll(/\[\[([^\]|#^]+)[^\]]*\]\]/g)) {
          const d = mc.getFirstLinkpathDest(m[1].trim(), p);
          if (d) to[d.path] = (to[d.path] || 0) + 1;
        }
        out[p] = to;
      }
      return out;
    },
  });
  /** A note's properties changed (Obsidian has re-read it). */
  mc.changed = (p) => mc.trigger('changed', tf(p));
  app.metadataCache = mc;

  const ws = new Events();
  ws.leaves = [];
  ws.getLeavesOfType = (t) => (t === 'markdown' ? ws.leaves : []);
  ws.onLayoutReady = (cb) => cb();
  ws.getActiveFile = () => (ws.leaves[0] ? ws.leaves[0].view.file : null);
  /** Open a note in an editor: → its Editor. */
  ws.open = (p) => {
    const file = tf(p);
    const editor = new Editor(app, file);
    ws.leaves.push({ view: { file, editor, getMode: () => 'source' } });
    ws.trigger('file-open', file);
    return editor;
  };
  ws.close = (p) => (ws.leaves = ws.leaves.filter((l) => l.view.file.path !== p));
  app.workspace = ws;

  app.fileManager = { generateMarkdownLink: (f, src, sub = '', alias = '') => `[[${f.basename}${sub}${alias ? '|' + alias : ''}]]` };
  app.plugins = { enabledPlugins: new Set(), plugins: {} };
  app.internalPlugins = { getPluginById: () => null };
  app.loadLocalStorage = (k) => app.local[k] ?? null;
  app.saveLocalStorage = (k, v) => void (app.local[k] = v);
  return app;
}

/** Load the built plugin with this app: → the plugin (onload run, start-up pause skipped by the test). */
export async function loadPlugin(app, data = {}, extra = {}) {
  const notices = app.notices;
  const el = () => ({ text: '', setText(t) { this.text = t; }, addClass() {}, toggleClass() {}, empty() {}, addEventListener() {}, createEl: el, createSpan: el, createDiv: el });
  class Plugin {
    constructor(a, manifest) {
      this.app = a;
      this.manifest = manifest;
      this.data = data;
    }
    async loadData() {
      return this.data;
    }
    async saveData(d) {
      this.data = JSON.parse(JSON.stringify(d));
    }
    registerEvent() {}
    registerMarkdownPostProcessor() {}
    registerEditorExtension() {}
    registerInterval() {}
    registerDomEvent() {}
    registerView() {}
    addCommand() {}
    addSettingTab(t) {
      this.settingTab = t;
    }
    addRibbonIcon() {}
    addStatusBarItem() {
      return el();
    }
  }
  const obsidian = {
    Plugin,
    Notice: class {
      constructor(m) {
        notices.push(m);
        this.noticeEl = { clicks: [], addEventListener: (t, cb) => this.noticeEl.clicks.push(cb) };
        app.lastNotice = this;
      }
    },
    ItemView: class {},
    Modal: class {
      constructor(a) {
        this.app = a;
        this.titleEl = el();
        this.contentEl = el();
      }
      open() {
        (a => (a.modals = a.modals || []).push(this))(this.app);
        if (this.onOpen) this.onOpen();
      }
      close() {}
    },
    MarkdownRenderer: { render: async (a, md, e) => e.setText(md) },
    PluginSettingTab: class {},
    Setting: class {},
    Platform: { isMobile: false, isLinux: true },
    TFile,
    TFolder,
    AbstractInputSuggest: class {},
    moment: () => ({ format: () => '2026-12-08' }),
  };
  Object.assign(obsidian, extra); // e.g. a working Setting for the settings-page tests (test/settings.test.mjs)
  const src = fs.readFileSync(new URL('../dist/task-router/main.js', import.meta.url), 'utf8');
  const module = { exports: null };
  const ctx = vm.createContext({ require: () => obsidian, module, window: { setTimeout: () => 0, clearTimeout() {}, setInterval: () => 0, crypto: globalThis.crypto }, crypto: globalThis.crypto, console, Date, Promise });
  vm.runInContext(src, ctx, { filename: 'main.js' });
  const P = module.exports;
  const plugin = new P(app, { id: 'task-router', dir: '.obsidian/plugins/task-router' });
  await plugin.onload();
  return plugin;
}
