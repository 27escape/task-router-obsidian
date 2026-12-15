/* ---- Excluded folders: added one at a time, with folder suggestions (spec 10) -----------------------------------
 * The settings page has a box that suggests the vault's folders as you type (Obsidian's AbstractInputSuggest, as in
 * Neon Work's path suggestions); picking one, or typing a folder and pressing Add or Enter, adds it to the list, and
 * each folder in the list has a remove button. No separators to get wrong.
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
  constructor(app, inputEl, onPick) {
    super(app, inputEl);
    this.app = app;
    this.inputEl = inputEl;
    this.onPick = onPick;
  }

  getSuggestions(q) {
    const t = String(q || '').trim().toLowerCase();
    return this.app.vault
      .getAllLoadedFiles()
      .filter((f) => typeof TFolder === 'function' && f instanceof TFolder && f.path !== '/' && f.path.toLowerCase().includes(t))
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

/** The Excluded folders part of the settings page. refresh(): draw the page again. */
function excludedFoldersSetting(el, plugin, refresh) {
  const s = plugin.settings;
  const add = async (path) => {
    const p = cleanFolder(path);
    if (!p) return;
    if (!isFolder(plugin.app, p)) return void new Notice(`TaskRouter: there is no folder called "${p}" in this vault.`);
    // already excluded (itself, or a folder it is inside): say so, rather than redraw with nothing new
    const covers = coveringFolder(s.excluded, p);
    if (covers) return void new Notice(covers === p ? `TaskRouter: ${p} is already excluded.` : `TaskRouter: ${p} is already excluded, as it is inside ${covers}.`);
    s.excluded.push(p);
    await plugin.saveSettings();
    new Notice(`TaskRouter: ${p} excluded.`);
    refresh();
  };
  let input = null;
  new Setting(el)
    .setName('Excluded folders')
    .setDesc('Tasks in these folders never move or follow a note, and nothing in them is changed. Add folders one at a time: start typing and pick from the list. Your templates folder was added when TaskRouter was installed.')
    .addText((t) => {
      input = t;
      t.setPlaceholder('Folder…');
      if (TrSuggestBase) new FolderSuggest(plugin.app, t.inputEl, add);
      t.inputEl.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') add(t.getValue());
      });
    })
    .addButton((b) => b.setButtonText('Add').onClick(() => add(input && input.getValue())));
  const list = el.createDiv('task-router-folders');
  list.createEl('p', { cls: 'setting-item-description', text: s.excluded.length ? `Excluded now (${s.excluded.length}):` : 'No folders excluded.' });
  for (const f of s.excluded) {
    const row = new Setting(list).setName(f).setClass('task-router-folder');
    if (!isFolder(plugin.app, f)) row.setDesc('Not in this vault (renamed or deleted?).');
    row.addExtraButton((b) =>
      b
        .setIcon('x')
        .setTooltip('Remove')
        .onClick(async () => {
          s.excluded = s.excluded.filter((x) => x !== f);
          await plugin.saveSettings();
          refresh();
        }),
    );
  }
}
