/* ---- Progress beside a task's "->" link, shown not written (spec 16.7) ---------------------------------------------
 * In the editor (live preview and source mode) a small figure follows the link of a task that follows a note: the
 * note's progress property, or a count of its checkboxes. It is drawn by the editor, as Neon Work's plan marks are,
 * so the note's text never changes: nothing to sync, nothing to clash with typing, always current. When a note
 * changes, every open editor redraws its figures. Reading view gets the same figure when the note is drawn. */

let trCmView = null;
try {
  trCmView = require('@codemirror/view'); // provided by Obsidian at runtime
  if (!trCmView || !trCmView.ViewPlugin || !trCmView.Decoration || !trCmView.WidgetType) trCmView = null;
} catch {
  trCmView = null; // no figures in the editor; nothing else depends on them
}

Object.assign(TaskRouterPlugin.prototype, {
  /** The figure for the note at `path`: '' when there is none (or showing progress is off). */
  progressFor(path) {
    const s = this.settings;
    if (!s.showProgress) return '';
    const file = path && this.app.vault.getAbstractFileByPath(path);
    if (!(file instanceof TFile)) return '';
    const cache = this.app.metadataCache.getFileCache(file) || {};
    const key = String(s.progressProperty || 'progress').trim();
    const fm = cache.frontmatter;
    const own = fm && Object.prototype.hasOwnProperty.call(fm, key) ? progressText(fm[key]) : '';
    if (own || !s.progressCount) return own;
    return checkboxProgress((cache.listItems || []).filter((li) => typeof li.task === 'string').map((li) => li.task));
  },

  initProgress() {
    this.progressGen = 0;
    this.registerEvent(this.app.metadataCache.on('changed', () => this.progressSoon()));
    this.registerMarkdownPostProcessor((el, ctx) => this.progressInReading(el, ctx));
    if (!trCmView || !this.registerEditorExtension) return;
    const plugin = this;
    const { ViewPlugin, Decoration, WidgetType } = trCmView;
    class ProgressWidget extends WidgetType {
      constructor(text) {
        super();
        this.text = text;
      }
      eq(o) {
        return o.text === this.text;
      }
      toDOM() {
        const span = document.createElement('span');
        span.className = 'task-router-progress';
        span.textContent = this.text;
        return span;
      }
      ignoreEvent() {
        return true;
      }
    }
    const ext = ViewPlugin.fromClass(
      class {
        constructor(view) {
          this.gen = -1;
          this.decorations = Decoration.none;
          this.build(view);
        }
        update(u) {
          if (u.docChanged || u.viewportChanged || this.gen !== plugin.progressGen) this.build(u.view);
        }
        build(view) {
          this.gen = plugin.progressGen;
          this.decorations = Decoration.none;
          try {
            if (!plugin.settings.showProgress) return;
            const info = typeof editorInfoField !== 'undefined' && editorInfoField ? view.state.field(editorInfoField, false) : null;
            const source = info && info.file ? info.file.path : '';
            if (!source) return;
            const rules = plugin.rules.current();
            const out = [];
            const doc = view.state.doc;
            for (const { from, to } of view.visibleRanges) {
              for (let pos = from; pos <= to; ) {
                const line = doc.lineAt(pos);
                pos = line.to + 1;
                const text = line.text;
                if (!text.includes('->') && !text.includes('→')) continue;
                const t = parseTaskLine(text);
                if (!t || !hasTaskTag(t.body, rules)) continue;
                const f = followLink(text);
                const end = f ? followLinkEnd(text) : -1;
                if (end < 0) continue;
                const fig = plugin.progressFor(plugin.resolveLink(f.linkpath, source));
                if (fig) out.push(Decoration.widget({ widget: new ProgressWidget(fig), side: 1 }).range(line.from + end));
              }
            }
            this.decorations = Decoration.set(out, true);
          } catch (e) {
            console.error('TaskRouter: progress figures', e);
          }
        }
      },
      { decorations: (v) => v.decorations },
    );
    this.registerEditorExtension(ext);
  },

  /** Redraw the figures a moment after notes change (many changes at once redraw once). */
  progressSoon() {
    if (this.progressTimer) window.clearTimeout(this.progressTimer);
    this.progressTimer = window.setTimeout(() => {
      this.progressTimer = null;
      this.progressRefresh();
    }, 300);
  },

  /** Redraw the figures in every open editor (a note or a setting changed). */
  progressRefresh() {
    this.progressGen = (this.progressGen || 0) + 1;
    if (this.app.workspace.updateOptions) this.app.workspace.updateOptions();
  },

  /** Reading view: the figure after a link that follows "->" in a task. */
  progressInReading(el, ctx) {
    if (!this.settings.showProgress) return;
    for (const a of el.querySelectorAll('li.task-list-item a.internal-link')) {
      const prev = a.previousSibling;
      if (!prev || prev.nodeType !== 3 || !/(->|→)\s*$/.test(prev.textContent)) continue;
      const href = a.getAttribute('data-href') || a.getAttribute('href') || '';
      const fig = this.progressFor(this.resolveLink(href.split('#')[0], ctx.sourcePath));
      if (fig) a.insertAdjacentElement('afterend', createSpan({ cls: 'task-router-progress', text: fig }));
    }
  },
});
