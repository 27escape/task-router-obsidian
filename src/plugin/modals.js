/* ---- Pop-ups: the whole-vault preview and the move log ---------------------------------------------------------- */

class RoutePreviewModal extends Modal {
  constructor(app, plugin, rows, onConfirm) {
    super(app);
    this.plugin = plugin;
    this.rows = rows;
    this.onConfirm = onConfirm;
  }

  onOpen() {
    const { contentEl: el, rows } = this;
    this.titleEl.setText('Route tasks in the whole vault');
    el.addClass('task-router-modal');
    if (!rows.length) {
      el.createEl('p', { text: 'No tasks to move: no task carries a tag that a note claims.' });
      return;
    }
    el.createEl('p', { text: `${rows.length} task${rows.length === 1 ? '' : 's'} would move:` });
    const ul = el.createEl('ul', { cls: 'task-router-list' });
    for (const r of rows) ul.createEl('li', { text: `${noteName(r.path)}: ${stubText(parseTaskLine(r.m.line).body)} → ${noteName(r.m.target)}` });
    if (this.plugin.settings.preview) el.createEl('p', { text: 'Preview mode is on, so they will only be logged. Switch preview mode off in the settings to move them.', cls: 'task-router-note' });
    new Setting(el)
      .addButton((b) => b.setButtonText('Cancel').onClick(() => this.close()))
      .addButton((b) =>
        b
          .setButtonText(this.plugin.settings.preview ? `Log ${rows.length} previews` : `Move ${rows.length} task${rows.length === 1 ? '' : 's'}`)
          .setCta()
          .onClick(() => {
            this.close();
            this.onConfirm();
          }),
      );
  }

  onClose() {
    this.contentEl.empty();
  }
}

class MoveLogModal extends Modal {
  constructor(app, plugin) {
    super(app);
    this.plugin = plugin;
  }

  onOpen() {
    const el = this.contentEl;
    this.titleEl.setText('TaskRouter move log');
    el.addClass('task-router-modal');
    const moves = this.plugin.log.moves.slice().reverse();
    if (!moves.length) {
      el.createEl('p', { text: 'Nothing has moved yet.' });
      return;
    }
    const ul = el.createEl('ul', { cls: 'task-router-list' });
    for (const m of moves) {
      const li = ul.createEl('li');
      const what = m.preview ? 'would move' : m.undone ? 'moved, then undone' : 'moved';
      li.createSpan({ text: `${m.time.slice(0, 16).replace('T', ' ')} · ${m.device || ''} · ` });
      const a = li.createEl('a', { text: noteName(m.source), href: '#' });
      a.addEventListener('click', (e) => {
        e.preventDefault();
        this.close();
        this.plugin.openAt(m.source);
      });
      li.createSpan({ text: ` ${what} to ` });
      const b = li.createEl('a', { text: noteName(m.target), href: '#' });
      b.addEventListener('click', (e) => {
        e.preventDefault();
        this.close();
        this.plugin.openAt(m.target);
      });
      li.createEl('div', { text: stubText((parseTaskLine((m.original || [''])[0]) || { body: '' }).body), cls: 'task-router-task' });
    }
  }

  onClose() {
    this.contentEl.empty();
  }
}
