/* ---- The problems panel and the status bar item (spec 9) --------------------------------------------------------
 * Lists: notes that claim the task tag (ignored as a route); tags claimed by more than one note; tasks with two or more route tags; taskrouter values that can't be
 * read; moves that failed; task rules that can't be used. On desktop a status bar item shows how many there are;
 * mobile has no status bar, so there it's the Notices, the ribbon icon and the "Show problems" command. */

const TR_PROBLEMS_VIEW = 'task-router-problems';

Object.assign(TaskRouterPlugin.prototype, {
  /** → [{ kind, title, items: [{ text, path, line }] }] (only the kinds that have something). */
  problems() {
    const out = [];
    if (this.rules && this.rules.problem) out.push({ kind: 'rules', title: 'Task rules', items: [{ text: this.rules.problem }] });
    const taskTag = this.rules ? taskTagOf(this.rules.current()) : '';
    const own = [...this.routes.claims].filter(([t]) => isTaskTag(t, taskTag)).map(([t, ps]) => ps.map((p) => ({ text: `${noteName(p)} claims #${t}, which marks every task, so it is ignored as a route`, path: p })));
    if (own.length) out.push({ kind: 'tasktag', title: 'Notes that claim the task tag (ignored)', items: own.flat() });
    const clash = [...this.routes.clashes].map(([t, ps]) => ps.map((p) => ({ text: `#${t} — claimed by ${noteName(p)}`, path: p })));
    if (clash.length) out.push({ kind: 'clash', title: 'Tags claimed by more than one note (these tags don’t move)', items: clash.flat() });
    const amb = [];
    for (const [p, list] of this.ambiguous) for (const a of list) amb.push({ text: `${noteName(p)}: ${a.line.trim()} (${a.tags.map((t) => '#' + t).join(', ')})`, path: p, line: a.i });
    if (amb.length) out.push({ kind: 'ambiguous', title: 'Tasks with two or more route tags (not moved)', items: amb });
    const bad = this.routes.bad.map((b) => ({ text: `${noteName(b.path)}: a taskrouter value is ${b.why}`, path: b.path }));
    if (bad.length) out.push({ kind: 'bad', title: 'taskrouter values that can’t be read', items: bad });
    const failed = this.failed.map((f) => ({ text: `${f.time.slice(0, 16).replace('T', ' ')} — ${noteName(f.source)} → ${noteName(f.target)}: ${f.message}`, path: f.source }));
    if (failed.length) out.push({ kind: 'failed', title: 'Moves that failed', items: failed });
    return out;
  },

  problemCount() {
    return this.problems().reduce((n, g) => n + g.items.length, 0);
  },

  refreshProblems() {
    if (!this.routes) return;
    const n = this.problemCount();
    if (this.statusEl) {
      this.statusEl.setText(n ? `TaskRouter: ${n} problem${n === 1 ? '' : 's'}` : '');
      this.statusEl.toggleClass('task-router-hidden', n === 0);
    }
    for (const l of this.app.workspace.getLeavesOfType(TR_PROBLEMS_VIEW)) if (l.view instanceof ProblemsView) l.view.render();
  },

  async showProblems() {
    const ws = this.app.workspace;
    let leaf = ws.getLeavesOfType(TR_PROBLEMS_VIEW)[0];
    if (!leaf) {
      leaf = ws.getRightLeaf(false);
      await leaf.setViewState({ type: TR_PROBLEMS_VIEW, active: true });
    }
    ws.revealLeaf(leaf);
  },

  /** Open a note, at a line when given. */
  async openAt(path, line) {
    const f = this.app.vault.getAbstractFileByPath(path);
    if (!(f instanceof TFile)) return;
    const leaf = this.app.workspace.getLeaf(false);
    await leaf.openFile(f, line == null ? {} : { eState: { line } });
  },
});

class ProblemsView extends ItemView {
  constructor(leaf, plugin) {
    super(leaf);
    this.plugin = plugin;
  }

  getViewType() {
    return TR_PROBLEMS_VIEW;
  }

  getDisplayText() {
    return 'TaskRouter problems';
  }

  getIcon() {
    return 'route';
  }

  async onOpen() {
    this.render();
  }

  render() {
    const el = this.contentEl;
    el.empty();
    el.addClass('task-router-problems');
    const groups = this.plugin.problems();
    if (!groups.length) {
      el.createEl('p', { text: 'No problems: every route works.', cls: 'task-router-none' });
      return;
    }
    for (const g of groups) {
      el.createEl('h4', { text: g.title });
      const ul = el.createEl('ul');
      for (const it of g.items) {
        const li = ul.createEl('li');
        if (it.path) {
          const a = li.createEl('a', { text: it.text, href: '#' });
          this.registerDomEvent(a, 'click', (e) => {
            e.preventDefault();
            this.plugin.openAt(it.path, it.line);
          });
        } else li.setText(it.text);
      }
    }
  }
}
