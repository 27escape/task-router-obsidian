/* ---- Moving a task, and undoing a move (spec 5 and 8) ----------------------------------------------------------
 * One move at a time. Just before writing, the note is read and planned again with the current routes, so a
 * renamed or deleted target, or a changed taskrouter property, is followed (8.2). The write order (8.1) means an
 * interruption leaves at worst a brief duplicate, never a lost task:
 *   1. source: the task gets its block id      2. target: the task goes in (unless that id is already there)
 *   3. source: the task and its children become the stub */

Object.assign(TaskRouterPlugin.prototype, {
  /** Queue a move found by planNote in the note at sourcePath. Resolves when it has run. */
  queueMove(sourcePath, m, opts = {}) {
    this.moveChain = (this.moveChain || Promise.resolve())
      .catch(() => {})
      .then(() => this.moveTask(sourcePath, m, opts))
      .catch((e) => this.moveFailed(sourcePath, m.target, e));
    return this.moveChain;
  },

  moveFailed(source, target, e) {
    console.error('TaskRouter: a move failed', e);
    this.failed.push({ time: new Date().toISOString(), source, target, message: String((e && e.message) || e) });
    if (this.failed.length > 50) this.failed.shift();
    new Notice(`TaskRouter: a task in ${noteName(source)} couldn't be moved (${(e && e.message) || e}). See the problems panel.`);
    this.refreshProblems();
  },

  /** Mark a note as written by TaskRouter (its change events are not someone typing). */
  ownWrite(file, fn) {
    this.ownAt.set(file.path, Date.now());
    return writeNote(this.app, file, fn).finally(() => this.ownAt.set(file.path, Date.now()));
  },

  async moveTask(sourcePath, found) {
    const vault = this.app.vault;
    const source = vault.getAbstractFileByPath(sourcePath);
    if (!(source instanceof TFile)) return;
    // plan again now: the task, its route and its target as they are at this moment (8.2)
    const rules = this.rules.current();
    const p = planNote(await readNote(this.app, source), { path: sourcePath, routes: this.routes.routes, claims: this.routes.claims, rules });
    const m = p.moves.find((x) => x.key === found.key && x.occurrence === found.occurrence);
    if (!m) return; // edited, gone, or no longer routed
    const target = vault.getAbstractFileByPath(m.target);
    if (!(target instanceof TFile)) throw new Error(`the target note ${noteName(m.target)} isn't there`);

    if (this.settings.preview) {
      if (!this.log.previewed(sourcePath, m.id)) {
        await this.log.add({ preview: true, source: sourcePath, target: m.target, id: m.id, tag: m.tag, original: [m.line] });
      }
      return;
    }

    // 1. the block id
    await this.ownWrite(source, (t) => addBlockId(t, m.key, m.occurrence, m.id));
    const block = taskBlock(await readNote(this.app, source), m.id);
    if (!block) return; // the line changed under us: try again later
    const own = isOwnId(m.id) && !splitBody(parseTaskLine(m.line).body).blockId;
    const original = own ? [block[0].replace(new RegExp(`\\s\\^${m.id}\\s*$`), ''), ...block.slice(1)] : block;

    // 2. the target
    const fm = this.app.fileManager;
    const backlink = this.settings.linkBack ? fm.generateMarkdownLink(source, target.path) : '';
    const moved = movedLines(block, { backlink, created: createdToken(moment().format('YYYY-MM-DD'), rules.dateFormat), id: m.id });
    await this.ownWrite(target, (t) => insertTask(t, moved, this.settings.heading, m.id));

    // 3. the stub
    const label = stubText(parseTaskLine(block[0]).body).replace(/[|[\]]/g, ' ').replace(/\s+/g, ' ').trim();
    const link = fm.generateMarkdownLink(target, sourcePath, `#^${m.id}`, label);
    const stub = stubLine(block[0], link, this.settings.stubPrefix);
    await this.ownWrite(source, (t) => replaceWithStub(t, m.id, () => stub));

    await this.log.add({ source: sourcePath, target: target.path, id: m.id, tag: m.tag, original, stub: [stub], moved });
  },

  /** "Route tasks in this note now": ignores the timers and the typed-here rule; still not under the cursor. */
  async routeNoteNow(file) {
    if (this.isExcluded(file.path)) return new Notice(`TaskRouter: ${noteName(file.path)} is in an excluded folder.`);
    this.rebuildRoutes(false);
    const text = await readNote(this.app, file);
    const p = planNote(text, { path: file.path, routes: this.routes.routes, claims: this.routes.claims, rules: this.rules.current() });
    this.setAmbiguous(file.path, p.ambiguous);
    const busy = this.busyLines(file.path);
    const go = p.moves.filter((m) => !busy.some(([a, b]) => rangesMeet(m.i, m.end, a, b)));
    for (const m of go) await this.queueMove(file.path, m);
    const held = p.moves.length - go.length;
    const verb = this.settings.preview ? 'would move (preview mode is on: see the move log)' : 'moved';
    new Notice(`TaskRouter: ${go.length} task${go.length === 1 ? '' : 's'} ${verb}${held ? `; ${held} left where the cursor is` : ''}.`);
  },

  /** "Route tasks in the whole vault": a preview list first, then the moves on confirmation. */
  async routeVault() {
    this.rebuildRoutes(false);
    const rows = [];
    const rules = this.rules.current();
    for (const f of this.app.vault.getMarkdownFiles()) {
      if (this.isExcluded(f.path)) continue;
      const text = await this.app.vault.cachedRead(f);
      const p = planNote(text, { path: f.path, routes: this.routes.routes, claims: this.routes.claims, rules });
      this.setAmbiguous(f.path, p.ambiguous);
      for (const m of p.moves) rows.push({ path: f.path, m });
    }
    new RoutePreviewModal(this.app, this, rows, async () => {
      for (const r of rows) await this.queueMove(r.path, r.m);
      new Notice(`TaskRouter: ${rows.length} task${rows.length === 1 ? '' : 's'} ${this.settings.preview ? 'logged as previews' : 'moved'}.`);
    }).open();
  },

  /** Undo the last move: only if neither note has been edited since (spec 8.4). */
  async undoLast() {
    const m = this.log.lastMove();
    if (!m) return new Notice('TaskRouter: there is no move to undo.');
    const vault = this.app.vault;
    const source = vault.getAbstractFileByPath(m.source);
    const target = vault.getAbstractFileByPath(m.target);
    if (!(source instanceof TFile) || !(target instanceof TFile)) return new Notice("TaskRouter: can't undo: one of the notes isn't there any more.");
    const s = replaceRun(await readNote(this.app, source), m.stub, m.original);
    const t = replaceRun(await readNote(this.app, target), m.moved, []);
    if (s === null) return new Notice(`TaskRouter: can't undo: the stub in ${noteName(m.source)} has been edited since the move.`);
    if (t === null) return new Notice(`TaskRouter: can't undo: the task in ${noteName(m.target)} has been edited since the move.`);
    await this.log.skip(m.source, m.original[0].trim()); // left alone until its line changes
    await this.ownWrite(source, (x) => replaceRun(x, m.stub, m.original) ?? x);
    await this.ownWrite(target, (x) => replaceRun(x, m.moved, []) ?? x);
    m.undone = true;
    await this.log.save();
    new Notice(`TaskRouter: the task is back in ${noteName(m.source)}. It won't move again until you change its line.`);
  },
});
