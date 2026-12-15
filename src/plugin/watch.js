/* ---- When to move (spec 6 and 7) --------------------------------------------------------------------------------
 * A note becomes "dirty" when it changes. Every few seconds each dirty note is checked:
 * - not open: eligible after the quiet time, or straight away once a note that was open has been closed;
 * - open in an editor: eligible after the longer open-note quiet time;
 * - a task moves only if its line read the same at the previous check (half-typed tags), the cursor or a selection
 *   isn't on it or its children in any open editor, and it was typed on this device: its line wasn't in the note
 *   when the note was opened here (the baseline) or arrived by sync. The primary device also routes notes changed
 *   from other sources.
 * Nothing happens until the start-up pause has passed, and the vault is never swept on its own. */

const TR_LOCAL_WINDOW = 10000; // a file change this soon after typing in it is our own typing being saved
const TR_OWN_WINDOW = 5000; // a file change this soon after TaskRouter wrote it is TaskRouter's

Object.assign(TaskRouterPlugin.prototype, {
  initWatch() {
    this.dirty = new Map(); // path → { at, external, wasOpen }
    this.baseline = new Map(); // path → Set of task-line keys that were there before typing here
    this.lastSeen = new Map(); // path → Set of keys found movable at the previous check
    this.typedAt = new Map(); // path → last time typed in here
    this.ownAt = new Map(); // path → last time TaskRouter wrote it
    const ws = this.app.workspace;
    const vault = this.app.vault;
    this.registerEvent(ws.on('editor-change', (editor, info) => {
      const f = info && info.file;
      if (!f || f.extension !== 'md') return;
      this.typedAt.set(f.path, Date.now());
      if (!this.baseline.has(f.path)) this.takeBaseline(f); // opened before TaskRouter saw it
      this.markDirty(f.path, false);
    }));
    this.registerEvent(ws.on('file-open', (f) => {
      if (f && f.extension === 'md' && !this.baseline.has(f.path)) this.takeBaseline(f);
    }));
    this.registerEvent(vault.on('modify', (f) => {
      if (!(f instanceof TFile) || f.extension !== 'md') return;
      const now = Date.now();
      if (now - (this.ownAt.get(f.path) || 0) < TR_OWN_WINDOW) return;
      if (now - (this.typedAt.get(f.path) || 0) < TR_LOCAL_WINDOW) return; // our typing, saved
      // changed from elsewhere (sync, another plugin, a script): its tasks weren't typed here
      if (this.baseline.has(f.path)) this.takeBaseline(f, true);
      if (this.isPrimary()) this.markDirty(f.path, true);
    }));
    this.registerEvent(vault.on('rename', (f, old) => {
      for (const m of [this.dirty, this.baseline, this.lastSeen, this.typedAt, this.ownAt, this.ambiguous]) {
        if (m.has(old)) {
          m.set(f.path, m.get(old));
          m.delete(old);
        }
      }
      this.log.renamed(old, f.path);
      this.routesSoon();
    }));
    this.registerEvent(vault.on('delete', (f) => {
      for (const m of [this.dirty, this.baseline, this.lastSeen, this.typedAt, this.ownAt, this.ambiguous]) m.delete(f.path);
      this.routesSoon();
    }));
    this.registerEvent(this.app.metadataCache.on('changed', () => this.routesSoon()));
  },

  markDirty(path, external) {
    if (this.isExcluded(path)) return;
    const d = this.dirty.get(path) || { at: 0, external: false, wasOpen: false };
    d.at = Date.now();
    d.external = d.external || external;
    d.wasOpen = d.wasOpen || viewsOf(this.app, path).length > 0;
    this.dirty.set(path, d);
  },

  /** The keys of the movable-looking task lines in a note's text (any route, any rules). */
  taskKeys(text) {
    const lines = splitLines(text);
    const ignored = ignoredLines(lines);
    const out = new Set();
    lines.forEach((l, i) => !ignored[i] && parseTaskLine(l) && out.add(l.trim()));
    return out;
  },

  /** Remember the task lines a note has now, as not typed here (add: keep the ones already remembered). */
  async takeBaseline(file, add = false) {
    try {
      const keys = this.taskKeys(await readNote(this.app, file));
      const prev = add ? this.baseline.get(file.path) : null;
      if (prev) for (const k of prev) keys.add(k);
      this.baseline.set(file.path, keys);
    } catch {
      /* the note went away */
    }
  },

  baselineOpenNotes() {
    for (const l of this.app.workspace.getLeavesOfType('markdown')) {
      const f = l.view && l.view.file;
      if (f && !this.baseline.has(f.path)) this.takeBaseline(f);
    }
  },

  /** Line ranges [from, to] that hold a cursor or a selection, in every editor showing this note. */
  busyLines(path) {
    const out = [];
    for (const v of viewsOf(this.app, path)) {
      if (!v.editor || v.getMode() !== 'source') continue;
      for (const s of v.editor.listSelections()) out.push([Math.min(s.anchor.line, s.head.line), Math.max(s.anchor.line, s.head.line)]);
    }
    return out;
  },

  tick() {
    if (!this.ready || this.checking) return;
    this.checking = true;
    this.checkDirty().finally(() => (this.checking = false));
  },

  async checkDirty() {
    const now = Date.now();
    for (const [path, d] of [...this.dirty]) {
      const open = viewsOf(this.app, path).length > 0;
      const wait = (open ? this.settings.openQuiet : this.settings.quiet) * 1000;
      const closedNow = !open && d.wasOpen;
      if (!closedNow && now - d.at < wait) continue;
      const file = this.app.vault.getAbstractFileByPath(path);
      if (!(file instanceof TFile) || this.isExcluded(path)) {
        this.dirty.delete(path);
        continue;
      }
      const left = await this.checkNote(file, d);
      if (!left) {
        this.dirty.delete(path);
        this.lastSeen.delete(path);
      } else {
        d.wasOpen = open; // checked again at the next tick, without waiting the quiet time again
        d.at = now - wait;
      }
    }
  },

  /**
   * Check one note: move what may move now. → true when tasks are waiting (another check is needed: a line seen
   * for the first time, or the cursor on it).
   */
  async checkNote(file, d) {
    const text = await readNote(this.app, file);
    const p = planNote(text, { path: file.path, routes: this.routes.routes, claims: this.routes.claims, rules: this.rules.current() });
    this.setAmbiguous(file.path, p.ambiguous);
    const base = this.baseline.get(file.path) || new Set();
    const busy = this.busyLines(file.path);
    const prev = this.lastSeen.get(file.path) || new Set();
    const seen = new Set();
    // tasks just typed with a "->" link take their note's status first (spec 16); their lines change, so look again
    const follow = await this.followTyped(file, text, base, busy);
    if (follow.changed) return true;
    let waiting = follow.waiting;
    for (const m of p.moves) {
      if (this.log.skipped(file.path, m.key)) continue;
      const typedHere = !base.has(m.key);
      if (!typedHere && !(d.external && this.isPrimary())) continue;
      if (busy.some(([a, b]) => rangesMeet(m.i, m.end, a, b))) {
        waiting = true;
        continue;
      }
      seen.add(`${m.key}\n${m.occurrence}`);
      if (!prev.has(`${m.key}\n${m.occurrence}`)) {
        waiting = true; // first sighting: move it if it reads the same next time
        continue;
      }
      await this.queueMove(file.path, m);
    }
    this.lastSeen.set(file.path, seen);
    return waiting;
  },

  setAmbiguous(path, list) {
    const had = this.ambiguous.has(path);
    if (list.length) this.ambiguous.set(path, list);
    else this.ambiguous.delete(path);
    if (had || list.length) this.refreshProblems();
  },
});
