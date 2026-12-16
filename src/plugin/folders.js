/* ---- Excluded folders: added one at a time, with folder suggestions (spec 10) -----------------------------------
 * The settings page shows a summary and a Manage button (as Obsidian's own Files and links → Excluded files). The
 * window it opens has a box that suggests the vault's folders as you type (Obsidian's AbstractInputSuggest, as in
 * Neon Work's path suggestions); picking one, or typing a folder and pressing Add or Enter, adds it, and each folder
 * in the list has a remove button. No separators to get wrong, and the settings page never redraws.
 * Settings saved before 0.2.1 could hold several folders in one entry ("2.Resources/templates, 4.Archive", typed
 * into the old text box): they are split on commas and new lines when the settings are loaded, unless the entry is
 * itself a folder in the vault. */

/** A folder path as kept: trimmed, without leading or trailing slashes. */
const cleanFolder = (f) => String(f == null ? '' : f).trim().replace(/^\/+|\/+$/g, '').trim();

/** Is there a folder at this path? */
const isFolder = (app, path) => {
  const f = path && app.vault.getAbstractFileByPath(path);
  return !!(f && typeof TFolder === 'function' && f instanceof TFolder);
};

/** The excluded list as kept: entries split where they hold commas or new lines (not real folders), cleaned, each once. */
function migrateFolders(list, exists) {
  const out = [];
  for (const entry of Array.isArray(list) ? list : []) {
    const whole = cleanFolder(entry);
    const parts = /[,\n]/.test(whole) && !exists(whole) ? whole.split(/[,\n]/) : [whole];
    for (const p of parts.map(cleanFolder)) if (p && !out.includes(p)) out.push(p);
  }
  return out;
}

/** The excluded folder that already covers this one (itself, or one it is inside), or ''. */
const coveringFolder = (list, p) => list.find((f) => p === f || p.startsWith(f + '/')) || '';

const TrSuggestBase = typeof AbstractInputSuggest === 'function' ? AbstractInputSuggest : null;

/** Folder suggestions for a text box: onPick(path) when one is chosen. */
class FolderSuggest extends (TrSuggestBase || class {}) {
  constructor(app, inputEl, onPick, skip) {
    super(app, inputEl);
    this.app = app;
    this.inputEl = inputEl;
    this.onPick = onPick;
    this.skip = skip || (() => false); // folders not to offer (already excluded)
  }

  getSuggestions(q) {
    const t = String(q || '').trim().toLowerCase();
    return this.app.vault
      .getAllLoadedFiles()
      .filter((f) => typeof TFolder === 'function' && f instanceof TFolder && f.path !== '/' && f.path.toLowerCase().includes(t) && !this.skip(f.path))
      .sort((a, b) => a.path.length - b.path.length || a.path.localeCompare(b.path))
      .slice(0, 50);
  }

  renderSuggestion(f, el) {
    el.setText(f.path);
  }

  selectSuggestion(f) {
    this.close();
    this.onPick(f.path);
  }
}

/**
 * One row of a list in a window: the name, an optional note, room for a control, and a remove button. Plain markup of
 * our own rather than Setting rows, whose spacing Obsidian and themes set (the first row differs). → the row element.
 */
function listRow(listEl, name, note, removeLabel, onRemove) {
  const row = listEl.createDiv('task-router-row');
  const label = row.createDiv('task-router-row-name');
  label.createSpan({ text: name });
  if (note) label.createSpan({ cls: 'task-router-row-note', text: ` (${note})` });
  row.controlEl = row.createDiv('task-router-row-control');
  new ExtraButtonComponent(row).setIcon('x').setTooltip(removeLabel).onClick(onRemove);
  return row;
}

/** The excluded folders in a few words: "2 folders: Templates, 4.Archive". */
function foldersSummary(list) {
  if (!list.length) return 'None.';
  const names = list.length <= 3 ? list.join(', ') : `${list.slice(0, 3).join(', ')} and ${list.length - 3} more`;
  return `${list.length} folder${list.length === 1 ? '' : 's'}: ${names}.`;
}

/** The Excluded folders row of the settings page: a summary and a Manage button that opens FolderModal. */
function excludedFoldersSetting(el, plugin) {
  const row = new Setting(el).setName('Excluded folders');
  const show = () => row.setDesc(`Tasks in these folders are never moved or changed. ${foldersSummary(plugin.settings.excluded)}`);
  row.addButton((b) => b.setButtonText('Manage').onClick(() => new FolderModal(plugin.app, plugin, show).open()));
  show();
  return row;
}

/**
 * The excluded folders, in a window of their own (as Obsidian's Files and links → Excluded files): a box with folder
 * suggestions and Add at the top, the list below with a remove button on each. Only the list is redrawn.
 */
class FolderModal extends Modal {
  constructor(app, plugin, onChange) {
    super(app);
    this.plugin = plugin;
    this.onChange = onChange;
  }

  onOpen() {
    const { contentEl: el } = this;
    this.titleEl.setText('Excluded folders');
    el.addClass('task-router-modal', 'task-router-folders-modal');
    el.createEl('p', { cls: 'setting-item-description', text: 'Tasks in these folders are never moved or changed. Your templates folder was added when TaskRouter was installed.' });
    const addRow = new Setting(el).setClass('task-router-folder-add');
    addRow.addText((t) => {
      this.input = t;
      t.setPlaceholder('Start typing a folder…');
      if (TrSuggestBase) this.suggest = new FolderSuggest(this.app, t.inputEl, (p) => this.add(p), (p) => !!coveringFolder(this.plugin.settings.excluded, p));
      t.inputEl.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          this.add(t.getValue());
        }
      });
    });
    addRow.addButton((b) => b.setButtonText('Add').setCta().onClick(() => this.add(this.input.getValue())));
    this.msgEl = el.createEl('p', { cls: 'setting-item-description task-router-folder-msg' });
    this.listEl = el.createDiv('task-router-folder-list');
    this.drawList();
    // Obsidian focuses the first box in a window once it has opened, and focus opens the suggestions over the list
    // (Kevin, 16 Dec): take the focus off it, so the suggestions open only when the box is clicked or typed in
    window.setTimeout(() => this.unfocus(), 0);
    window.setTimeout(() => this.unfocus(), 50);
  }

  unfocus() {
    if (!this.input) return;
    if (document.activeElement === this.input.inputEl) this.input.inputEl.blur();
    if (this.suggest && this.suggest.close) this.suggest.close();
  }

  /** A line under the box: what just happened, or why nothing did. */
  say(text, warn = false) {
    this.msgEl.setText(text);
    this.msgEl.toggleClass('mod-warning', warn);
  }

  async add(path) {
    const s = this.plugin.settings;
    const p = cleanFolder(path);
    if (!p) return;
    if (!isFolder(this.app, p)) return this.say(`There is no folder called "${p}" in this vault.`, true);
    const covers = coveringFolder(s.excluded, p);
    if (covers) return this.say(covers === p ? `${p} is already excluded.` : `${p} is already excluded: it is inside ${covers}.`);
    s.excluded.push(p);
    await this.plugin.saveSettings();
    this.input.setValue('');
    this.say(`${p} added.`);
    this.changed();
  }

  async remove(f) {
    const s = this.plugin.settings;
    s.excluded = s.excluded.filter((x) => x !== f);
    await this.plugin.saveSettings();
    this.say(`${f} removed.`);
    this.changed();
  }

  changed() {
    this.drawList();
    if (this.onChange) this.onChange();
  }

  drawList() {
    const list = this.listEl;
    list.empty();
    const s = this.plugin.settings;
    if (!s.excluded.length) {
      list.createEl('p', { cls: 'setting-item-description', text: 'No folders excluded.' });
      return;
    }
    for (const f of s.excluded) listRow(list, f, isFolder(this.app, f) ? '' : 'not in this vault', `Remove ${f}`, () => this.remove(f));
  }

  onClose() {
    this.contentEl.empty();
  }
}
