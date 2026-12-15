/* ---- The settings page (spec 11) -------------------------------------------------------------------------------- */

class TaskRouterSettingTab extends PluginSettingTab {
  constructor(app, plugin) {
    super(app, plugin);
    this.plugin = plugin;
  }

  async display() {
    const { containerEl: el, plugin } = this;
    const s = plugin.settings;
    const save = async (refresh = false) => {
      await plugin.saveSettings();
      if (refresh) {
        await plugin.rules.refresh();
        this.display();
      }
    };
    await plugin.rules.refresh();
    el.empty();

    new Setting(el)
      .setName('Preview mode')
      .setDesc('Log what would move and change no notes. On after installing, so tasks that already carry a route tag never move until you have seen them (Show move log).')
      .addToggle((t) => t.setValue(s.preview).onChange(async (v) => ((s.preview = v), save())));

    new Setting(el).setName('Task rules').setHeading();
    const tasksOn = tasksPluginOn(plugin.app);
    new Setting(el)
      .setName('Task rules from')
      .setDesc(tasksOn ? 'Which task tag and created-date format to use.' : 'The Tasks plugin is off or not installed, so TaskRouter uses its own rules.')
      .addDropdown((d) => {
        if (tasksOn || s.rulesFrom === 'tasks') d.addOption('tasks', 'Tasks plugin');
        d.addOption('own', 'TaskRouter');
        d.setValue(s.rulesFrom).onChange(async (v) => ((s.rulesFrom = v), save(true)));
      });
    if (plugin.rules.tasks) {
      const t = plugin.rules.tasks;
      el.createEl('p', { cls: 'setting-item-description task-router-note', text: `The Tasks plugin has: task tag ${t.globalFilter ? `"${t.globalFilter}"` : '(none: every checkbox is a task)'}, dates in ${t.dateFormat === 'dataview' ? 'Dataview' : 'Tasks emoji'} format.` });
    }
    if (plugin.rules.problem) el.createEl('p', { cls: 'setting-item-description mod-warning', text: plugin.rules.problem });
    if (s.rulesFrom === 'own' || plugin.rules.problem) {
      new Setting(el)
        .setName('Task tag')
        .setDesc('The tag that makes a checkbox a task, e.g. #task. Empty: every checkbox with a route tag counts.')
        .addText((t) => t.setPlaceholder('#task').setValue(s.taskTag).onChange(async (v) => ((s.taskTag = v.trim()), save())));
      new Setting(el)
        .setName('Created date format')
        .addDropdown((d) => d.addOption('emoji', 'Tasks emoji (➕ 2026-12-08)').addOption('dataview', 'Dataview ([created:: 2026-12-08])').setValue(s.dateFormat).onChange(async (v) => ((s.dateFormat = v), save())));
    }

    new Setting(el).setName('Moved tasks').setHeading();
    new Setting(el)
      .setName('Tasks heading')
      .setDesc('The level-2 heading moved tasks go under, newest first. Added at the end of the note when missing.')
      .addText((t) => t.setValue(s.heading).onChange(async (v) => ((s.heading = v.trim() || 'Tasks'), save())));
    new Setting(el)
      .setName('Stub prefix')
      .setDesc('Shown before the link left where the task was. Empty for none.')
      .addText((t) => t.setValue(s.stubPrefix).onChange(async (v) => ((s.stubPrefix = v.trim()), save())));
    new Setting(el)
      .setName('Link back to the source')
      .setDesc('Add "(from [[note]])" to the moved task, before its dates.')
      .addToggle((t) => t.setValue(s.linkBack).onChange(async (v) => ((s.linkBack = v), save())));

    new Setting(el).setName('Tasks that follow a note').setHeading();
    new Setting(el)
      .setName('Follow linked notes’ status')
      .setDesc('A task with "-> [[note]]" takes its checkbox from that note’s status: when the status changes, and when you type the task. A task you tick by hand stays as you set it until the status next changes.')
      .addToggle((t) => t.setValue(s.follow).onChange(async (v) => ((s.follow = v), save(), this.display())));
    if (s.follow) {
      new Setting(el)
        .setName('Status property')
        .setDesc('The property that holds a note’s status.')
        .addText((t) => t.setPlaceholder('status').setValue(s.statusProperty).onChange(async (v) => ((s.statusProperty = v.trim() || 'status'), save())));
      const bad = parseStatusMap(s.statusMap).bad;
      new Setting(el)
        .setName('Status to checkbox')
        .setDesc('One rule per line: statuses, a colon, then the checkbox, e.g. "inprogress: [/]". A status not listed leaves the task alone.' + (bad.length ? ` Line ${bad.join(', ')} can’t be read.` : ''))
        .addTextArea((t) => {
          t.setValue(s.statusMap).onChange(async (v) => ((s.statusMap = v), save()));
          t.inputEl.rows = 6;
        })
        .addExtraButton((b) => b.setIcon('reset').setTooltip('Back to the default').onClick(async () => ((s.statusMap = TR_STATUS_MAP_DEFAULT), await save(), this.display())));
    }

    new Setting(el).setName('Timing').setHeading();
    const times = (name, desc, key) =>
      new Setting(el)
        .setName(name)
        .setDesc(desc)
        .addDropdown((d) => {
          for (const n of TR_TIMES) d.addOption(String(n), `${n} seconds`);
          d.setValue(String(s[key])).onChange(async (v) => ((s[key] = Number(v)), save()));
        });
    times('Quiet time', 'A note that isn’t open moves its tasks after this long without changes (straight away once you close it).', 'quiet');
    times('Open-note quiet time', 'The note open in an editor waits this long. A task never moves while the cursor is on it.', 'openQuiet');
    times('Start-up pause', 'Nothing moves until Obsidian has loaded and this long has passed, so sync can settle.', 'startupPause');

    new Setting(el).setName('Notes').setHeading();
    new Setting(el)
      .setName('Excluded folders')
      .setDesc('One folder per line. Tasks in these folders never move. Your templates folder was added when TaskRouter was installed.')
      .addTextArea((t) => {
        t.setValue(s.excluded.join('\n')).onChange(async (v) => ((s.excluded = v.split('\n').map((x) => x.trim()).filter(Boolean)), save()));
        t.inputEl.rows = 4;
      });

    new Setting(el).setName('Devices').setHeading();
    new Setting(el)
      .setName('This device’s name')
      .setDesc('Kept on this device only.')
      .addText((t) =>
        t.setValue(plugin.device.name).onChange(async (v) => {
          plugin.device.name = v.trim() || defaultDeviceName(plugin.device.id);
          saveDevice(plugin.app, plugin.device);
          if (plugin.isPrimary()) {
            s.primary.name = plugin.device.name;
            await save();
          }
        }),
      );
    const prim = s.primary ? (plugin.isPrimary() ? `${s.primary.name} (this device)` : s.primary.name) : 'none';
    new Setting(el)
      .setName(`Primary router: ${prim}`)
      .setDesc('Every device routes the tasks typed on it. The primary device also routes tasks that arrive from elsewhere: sync, templates, other plugins, scripts. Set it on one device only. If your plugin settings don’t sync between devices, each device could claim it.')
      .addButton((b) =>
        b
          .setButtonText(plugin.isPrimary() ? 'Stop being primary' : 'Make this device primary')
          .onClick(async () => {
            if (plugin.isPrimary()) {
              s.primary = null;
              await save();
            } else await plugin.makePrimary();
            this.display();
          }),
      );
  }
}
