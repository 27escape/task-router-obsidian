/* ---- The settings page (spec 11) --------------------------------------------------------------------------------
 * Built once each time it is opened, then changed in place: nothing redraws the page, so it never jumps back to the
 * top. Settings that only matter when another is set are shown and hidden where they are (shown()). Lists are kept
 * in windows of their own, opened from a summary row (the folder list, folders.js; the status map, status-map.js),
 * as Obsidian's own Files and links → Excluded files does. Headings and text follow Obsidian's plugin guidelines:
 * general settings first with no heading, sentence case, one short line of description each. */

/** Show or hide a setting row where it is. */
const shown = (setting, on) => setting && setting.settingEl.toggleClass('task-router-hidden', !on);

class TaskRouterSettingTab extends PluginSettingTab {
  constructor(app, plugin) {
    super(app, plugin);
    this.plugin = plugin;
  }

  async display() {
    const { containerEl: el, plugin } = this;
    const s = plugin.settings;
    const save = () => plugin.saveSettings();
    await plugin.rules.refresh();
    el.empty();

    // ---- general (no heading)
    new Setting(el)
      .setName('Preview mode')
      .setDesc('Log what would move (Show move log) and change no notes.')
      .addToggle((t) => t.setValue(s.preview).onChange(async (v) => ((s.preview = v), save())));

    // ---- task rules
    new Setting(el).setName('Task rules').setHeading();
    const tasksOn = tasksPluginOn(plugin.app);
    const from = new Setting(el).setName('Task rules from').addDropdown((d) => {
      if (tasksOn || s.rulesFrom === 'tasks') d.addOption('tasks', 'Tasks plugin');
      d.addOption('own', 'TaskRouter');
      d.setValue(s.rulesFrom).onChange(async (v) => {
        s.rulesFrom = v;
        await save();
        await plugin.rules.refresh();
        showRules();
      });
    });
    const taskTag = new Setting(el)
      .setName('Task tag')
      .setDesc('The tag that makes a checkbox a task. Empty: every checkbox counts.')
      .addText((t) => t.setPlaceholder('#task').setValue(s.taskTag).onChange(async (v) => ((s.taskTag = v.trim()), save())));
    const dateFormat = new Setting(el).setName('Created date format').addDropdown((d) =>
      d
        .addOption('emoji', 'Tasks emoji (➕ 2026-12-08)')
        .addOption('dataview', 'Dataview ([created:: 2026-12-08])')
        .setValue(s.dateFormat)
        .onChange(async (v) => ((s.dateFormat = v), save())),
    );
    const showRules = () => {
      const r = plugin.rules;
      let desc = tasksOn ? 'Which task tag and created-date format to use.' : 'The Tasks plugin is off or not installed.';
      if (r.problem) desc = r.problem;
      else if (s.rulesFrom === 'tasks' && r.tasks) desc = `The Tasks plugin's: task tag ${r.tasks.globalFilter ? `"${r.tasks.globalFilter}"` : '(none)'}, ${r.tasks.dateFormat === 'dataview' ? 'Dataview' : 'emoji'} dates.`;
      from.setDesc(desc);
      from.descEl.toggleClass('mod-warning', !!r.problem);
      const own = s.rulesFrom === 'own' || !!r.problem;
      shown(taskTag, own);
      shown(dateFormat, own);
    };
    showRules();

    // ---- moved tasks
    new Setting(el).setName('Moved tasks').setHeading();
    new Setting(el)
      .setName('Tasks heading')
      .setDesc('The level-2 heading moved tasks go under, newest first.')
      .addText((t) => t.setValue(s.heading).onChange(async (v) => ((s.heading = v.trim() || 'Tasks'), save())));
    new Setting(el)
      .setName('Stub prefix')
      .setDesc('Shown before the link left where the task was.')
      .addText((t) => t.setValue(s.stubPrefix).onChange(async (v) => ((s.stubPrefix = v.trim()), save())));
    new Setting(el)
      .setName('Link back to the source')
      .setDesc('Add "(from [[note]])" to the moved task.')
      .addToggle((t) => t.setValue(s.linkBack).onChange(async (v) => ((s.linkBack = v), save())));

    // ---- where TaskRouter looks
    new Setting(el).setName('Where TaskRouter looks').setHeading();
    excludedFoldersSetting(el, plugin); // folders.js

    // ---- tasks that follow a note
    new Setting(el).setName('Tasks that follow a note').setHeading();
    new Setting(el)
      .setName('Follow linked notes’ status')
      .setDesc('A task with "-> [[note]]" takes its checkbox from that note’s status.')
      .addToggle((t) =>
        t.setValue(s.follow).onChange(async (v) => {
          s.follow = v;
          await save();
          shown(prop, v);
          shown(map, v);
        }),
      );
    const prop = new Setting(el)
      .setName('Status property')
      .setDesc('The property that holds a note’s status.')
      .addText((t) => t.setPlaceholder('status').setValue(s.statusProperty).onChange(async (v) => ((s.statusProperty = v.trim() || 'status'), save())));
    const map = statusMapSetting(el, plugin); // status-map.js
    shown(prop, s.follow);
    shown(map, s.follow);
    new Setting(el)
      .setName('Show progress beside the link')
      .setDesc('Shown, not written into the note: the linked note’s progress, or its checkboxes counted.')
      .addToggle((t) =>
        t.setValue(s.showProgress).onChange(async (v) => {
          s.showProgress = v;
          await save();
          shown(progProp, v);
          shown(progCount, v);
          plugin.progressRefresh();
        }),
      );
    const progProp = new Setting(el)
      .setName('Progress property')
      .setDesc('A number, a percentage or a fraction, e.g. 60, 60% or 3/5.')
      .addText((t) =>
        t.setPlaceholder('progress').setValue(s.progressProperty).onChange(async (v) => {
          s.progressProperty = v.trim() || 'progress';
          await save();
          plugin.progressRefresh();
        }),
      );
    const progCount = new Setting(el)
      .setName('Count checkboxes')
      .setDesc('When a note has no progress property: its checkboxes done, e.g. 4/7.')
      .addToggle((t) =>
        t.setValue(s.progressCount).onChange(async (v) => {
          s.progressCount = v;
          await save();
          plugin.progressRefresh();
        }),
      );
    shown(progProp, s.showProgress);
    shown(progCount, s.showProgress);

    // ---- devices
    new Setting(el).setName('Devices').setHeading();
    let primary = null;
    let primaryBtn = null;
    const showPrimary = () => {
      const p = s.primary ? (plugin.isPrimary() ? `${s.primary.name} (this device)` : s.primary.name) : 'None.';
      primary.setDesc(`${p} It also routes tasks that arrive by sync or from other plugins.`);
      primaryBtn.setText(plugin.isPrimary() ? 'Stop being primary' : 'Make this device primary');
    };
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
            showPrimary();
          }
        }),
      );
    primary = new Setting(el).setName('Primary router').addButton((b) => {
      primaryBtn = b.buttonEl;
      b.onClick(async () => {
        if (plugin.isPrimary()) {
          s.primary = null;
          await save();
        } else await plugin.makePrimary();
        showPrimary();
      });
    });
    showPrimary();

    // ---- timing (rarely changed: last)
    new Setting(el).setName('Timing').setHeading();
    const times = (name, desc, key) =>
      new Setting(el)
        .setName(name)
        .setDesc(desc)
        .addDropdown((d) => {
          for (const n of TR_TIMES) d.addOption(String(n), `${n} seconds`);
          d.setValue(String(s[key])).onChange(async (v) => ((s[key] = Number(v)), save()));
        });
    times('Quiet time', 'How long a note that isn’t open waits before its tasks move.', 'quiet');
    times('Open-note quiet time', 'How long the note you are typing in waits.', 'openQuiet');
    times('Start-up pause', 'Nothing moves until this long after Obsidian has loaded.', 'startupPause');
  }
}
