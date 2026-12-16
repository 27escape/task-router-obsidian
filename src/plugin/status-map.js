/* ---- Status to checkbox: a summary row and a window to edit it (spec 16.3) ----------------------------------------
 * The setting is kept as text ("inprogress: [/]", one line per checkbox; settings key statusMap), but nobody types
 * it any more: the window lists one row per status with a checkbox drop-down and a remove button, and a row at the top
 * to add a status. Only the list in the window is redrawn. */

// checkbox characters offered, with what they usually mean (the Tasks plugin's and common themes' conventions)
const TR_CHECKBOXES = [
  [' ', 'to do'],
  ['/', 'in progress'],
  ['x', 'done'],
  ['-', 'cancelled'],
  ['~', 'paused'],
  ['>', 'forwarded'],
  ['<', 'scheduled'],
  ['!', 'important'],
  ['?', 'question'],
];

/** A drop-down of checkbox characters (plus `extra`, one not in the list), set to c. */
function checkboxDropdown(d, c, onChange) {
  const opts = [...TR_CHECKBOXES];
  if (c && !opts.some(([x]) => x === c)) opts.push([c, 'custom']);
  for (const [x, label] of opts) d.addOption(x, `[${x}] ${label}`);
  d.setValue(c);
  if (onChange) d.onChange(onChange);
  return d;
}

/** The Status to checkbox row of the settings page: a summary and an Edit button. */
function statusMapSetting(el, plugin) {
  const row = new Setting(el).setName('Status to checkbox');
  const show = () => {
    const n = statusMapRows(plugin.settings.statusMap).length;
    row.setDesc(`Which checkbox each status gives (${n} status${n === 1 ? '' : 'es'}). Other statuses leave the task alone.`);
  };
  row.addButton((b) => b.setButtonText('Edit').onClick(() => new StatusMapModal(plugin.app, plugin, show).open()));
  show();
  return row;
}

class StatusMapModal extends Modal {
  constructor(app, plugin, onChange) {
    super(app);
    this.plugin = plugin;
    this.onChange = onChange;
  }

  onOpen() {
    const { contentEl: el } = this;
    this.titleEl.setText('Status to checkbox');
    el.addClass('task-router-modal', 'task-router-status-modal');
    el.createEl('p', { cls: 'setting-item-description', text: 'When a linked note’s status changes to one of these, its tasks get this checkbox.' });
    this.rows = statusMapRows(this.plugin.settings.statusMap);
    let name = null;
    let c = '/';
    const add = new Setting(el).setClass('task-router-status-add');
    add.addText((t) => {
      name = t;
      t.setPlaceholder('New status, e.g. review');
      t.inputEl.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          this.add(name, c);
        }
      });
    });
    add.addDropdown((d) => checkboxDropdown(d, c, (v) => (c = v)));
    add.addButton((b) => b.setButtonText('Add').setCta().onClick(() => this.add(name, c)));
    this.msgEl = el.createEl('p', { cls: 'setting-item-description task-router-folder-msg' });
    this.listEl = el.createDiv('task-router-folder-list');
    this.drawList();
    new Setting(el).addButton((b) =>
      b.setButtonText('Back to the default').onClick(async () => {
        this.rows = statusMapRows(TR_STATUS_MAP_DEFAULT);
        await this.save('Back to the default.');
      }),
    );
  }

  async add(text, c) {
    const st = normStatus(text.getValue());
    if (!st) return;
    if (this.rows.some((r) => r.status === st)) {
      this.msgEl.setText(`${st} is already in the list.`);
      return;
    }
    this.rows.push({ status: st, c });
    text.setValue('');
    await this.save(`${st} added.`);
  }

  async save(message) {
    this.plugin.settings.statusMap = formatStatusMap(this.rows);
    await this.plugin.saveSettings();
    this.msgEl.setText(message || '');
    this.drawList();
    if (this.onChange) this.onChange();
  }

  drawList() {
    const list = this.listEl;
    list.empty();
    if (!this.rows.length) {
      list.createEl('p', { cls: 'setting-item-description', text: 'No statuses: tasks never follow their notes.' });
      return;
    }
    for (const r of this.rows) {
      new Setting(list)
        .setName(r.status)
        .setClass('task-router-folder')
        .addDropdown((d) => checkboxDropdown(d, r.c, async (v) => ((r.c = v), this.save(`${r.status} → [${v}].`))))
        .addExtraButton((b) =>
          b
            .setIcon('x')
            .setTooltip(`Remove ${r.status}`)
            .onClick(async () => {
              this.rows = this.rows.filter((x) => x !== r);
              await this.save(`${r.status} removed.`);
            }),
        );
    }
  }

  onClose() {
    this.contentEl.empty();
  }
}
