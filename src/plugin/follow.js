/* ---- Tasks that follow their linked note's status (spec 16) ----------------------------------------------------
 * A task line with "-> [[Note]]" follows that note: when the note's status property changes to a value the status
 * map knows, every task following it gets the matching checkbox, wherever the task is. A task you tick by hand is
 * left as you set it until the note's status next changes. A task just typed with an empty checkbox takes the
 * note's current status. Off unless switched on; preview mode writes nothing and says what would change.
 * As with moves (spec 7), a status changed on this device (typed, or in a note open here) is followed here; the primary device also follows
 * changes from elsewhere (sync, other plugins, scripts), including those made while it wasn't running: each device
 * keeps the statuses it last saw in its own storage (not synced), so it can tell at start-up what changed. */

const TR_STATUS_KEY = 'task-router-statuses';

Object.assign(TaskRouterPlugin.prototype, {
  initFollow() {
    this.statuses = null; // path → status, as last seen on this device (null until start-up has read them)
    this.registerEvent(this.app.metadataCache.on('changed', (f) => this.statusChanged(f)));
    this.registerEvent(this.app.vault.on('rename', (f, old) => {
      if (this.statuses && this.statuses.has(old)) {
        this.statuses.set(f.path, this.statuses.get(old));
        this.statuses.delete(old);
        this.saveStatuses();
      }
    }));
    this.registerEvent(this.app.vault.on('delete', (f) => {
      if (this.statuses && this.statuses.delete(f.path)) this.saveStatuses();
    }));
  },

  statusMap() {
    return parseStatusMap(this.settings.statusMap).map;
  },

  /** A note's status, as compared ('' when it has none). */
  statusOf(file) {
    const fm = (this.app.metadataCache.getFileCache(file) || {}).frontmatter;
    const key = String(this.settings.statusProperty || 'status').trim();
    return fm && Object.prototype.hasOwnProperty.call(fm, key) ? normStatus(fm[key]) : '';
  },

  /** Every note's status now: path → status (notes without one left out). */
  currentStatuses() {
    const out = new Map();
    for (const f of this.app.vault.getMarkdownFiles()) {
      const s = this.statusOf(f);
      if (s) out.set(f.path, s);
    }
    return out;
  },

  saveStatuses() {
    try {
      if (this.app.saveLocalStorage) this.app.saveLocalStorage(TR_STATUS_KEY, Object.fromEntries(this.statuses));
    } catch {
      /* not kept: next start-up just won't see what changed while away */
    }
  },

  /** At the end of the start-up pause: what changed while this device wasn't running (followed on the primary). */
  async startFollow() {
    let saved = null;
    try {
      saved = this.app.loadLocalStorage ? this.app.loadLocalStorage(TR_STATUS_KEY) : null;
    } catch {
      saved = null;
    }
    const before = new Map(saved && typeof saved === 'object' ? Object.entries(saved) : []);
    this.statuses = this.currentStatuses();
    this.saveStatuses();
    if (!saved || !this.settings.follow || !this.isPrimary()) return;
    for (const c of statusChanges(before, this.statuses)) await this.followStatus(c.path, c.to);
  },

  /** Obsidian has re-read a note: follow its status if it changed here (or anywhere, on the primary device). */
  async statusChanged(file) {
    if (!this.statuses || !(file instanceof TFile) || file.extension !== 'md') return;
    const now = this.statusOf(file);
    const prev = this.statuses.get(file.path) || '';
    if (now === prev) return;
    if (now) this.statuses.set(file.path, now);
    else this.statuses.delete(file.path);
    this.saveStatuses();
    if (!now || !this.settings.follow || !this.ready) return;
    // changed here: typed in it just now, or it is open here (the Properties panel may not count as typing)
    const here = Date.now() - (this.typedAt.get(file.path) || 0) < TR_LOCAL_WINDOW || viewsOf(this.app, file.path).length > 0;
    if (here || this.isPrimary()) await this.followStatus(file.path, now);
  },

  /** The note a link in `source` points to, or null. */
  resolveLink(linkpath, source) {
    const mc = this.app.metadataCache;
    const f = mc.getFirstLinkpathDest ? mc.getFirstLinkpathDest(linkpath, source) : null;
    return f ? f.path : null;
  },

  followCtx(source) {
    return { rules: this.rules.current(), resolve: (lp) => this.resolveLink(lp, source) };
  },

  /** The notes that link to this one (Obsidian's link index). */
  notesLinkingTo(path) {
    const rl = this.app.metadataCache.resolvedLinks || {};
    return Object.keys(rl).filter((s) => s !== path && rl[s] && rl[s][path]);
  },

  /** Give every task following the note at `path` the checkbox its status maps to. → how many tasks changed. */
  async followStatus(path, status) {
    const c = this.statusMap().get(status);
    if (c === undefined) return 0;
    let n = 0;
    for (const src of this.notesLinkingTo(path)) {
      const file = this.app.vault.getAbstractFileByPath(src);
      if (!(file instanceof TFile) || this.isExcluded(src)) continue;
      const ctx = this.followCtx(src);
      const { changed } = followUpdate(await readNote(this.app, file), path, c, ctx);
      if (!changed) continue;
      n += changed;
      if (!this.settings.preview) await this.ownWrite(file, (t) => followUpdate(t, path, c, ctx).text);
    }
    if (n) {
      const verb = this.settings.preview ? 'would be set (preview mode is on)' : 'set';
      new Notice(`TaskRouter: ${n} task${n === 1 ? '' : 's'} following ${noteName(path)} ${verb} to [${c}] (${status}).`);
    }
    return n;
  },

  /**
   * Tasks just typed in this note (not in its baseline) with an empty checkbox and a "->" link take the linked
   * note's status. Lines under the cursor wait. → { changed, waiting }: either means check the note again.
   */
  async followTyped(file, text, base, busy) {
    if (!this.settings.follow) return { changed: false, waiting: false };
    const map = this.statusMap();
    const ctx = this.followCtx(file.path);
    let waiting = false;
    const want = new Map(); // line index → checkbox
    for (const f of followTasks(text, ctx)) {
      if (f.status !== ' ' || base.has(f.line.trim())) continue;
      const target = this.app.vault.getAbstractFileByPath(f.target);
      const c = target instanceof TFile ? map.get(this.statusOf(target)) : undefined;
      if (c === undefined || c === ' ') continue;
      if (busy.some(([a, b]) => rangesMeet(f.i, f.i, a, b))) {
        waiting = true;
        continue;
      }
      want.set(f.line.trim(), c);
    }
    if (!want.size || this.settings.preview) return { changed: false, waiting };
    await this.ownWrite(file, (t) => {
      const lines = splitLines(t);
      for (const f of followTasks(t, ctx)) {
        const c = f.status === ' ' && want.get(f.line.trim());
        if (c) lines[f.i] = setCheckbox(lines[f.i], c);
      }
      return lines.join(/\r\n/.test(t) ? '\r\n' : '\n');
    });
    return { changed: true, waiting }; // its lines changed: check again before anything moves
  },

  /** "Bring tasks in this note up to date with their linked notes": every following task, hand-set ones too. */
  async followNoteNow(file) {
    const map = this.statusMap();
    const ctx = this.followCtx(file.path);
    const text = await readNote(this.app, file);
    const plan = [];
    for (const f of followTasks(text, ctx)) {
      const target = this.app.vault.getAbstractFileByPath(f.target);
      const c = target instanceof TFile ? map.get(this.statusOf(target)) : undefined;
      if (c !== undefined && c !== f.status) plan.push({ line: f.line.trim(), c });
    }
    if (plan.length && !this.settings.preview) {
      await this.ownWrite(file, (t) => {
        const lines = splitLines(t);
        const todo = new Map(plan.map((p) => [p.line, p.c]));
        for (const f of followTasks(t, ctx)) if (todo.has(f.line.trim())) lines[f.i] = setCheckbox(lines[f.i], todo.get(f.line.trim()));
        return lines.join(/\r\n/.test(t) ? '\r\n' : '\n');
      });
    }
    const verb = this.settings.preview ? 'would change (preview mode is on)' : 'brought up to date';
    new Notice(plan.length ? `TaskRouter: ${plan.length} task${plan.length === 1 ? '' : 's'} ${verb}.` : 'TaskRouter: every task here already matches its linked note.');
  },
});
