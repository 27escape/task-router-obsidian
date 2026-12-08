/* ---- Task rules: the task tag and the created-date format (spec 11) -------------------------------------------
 * From the Tasks plugin (its global filter and task format) or from TaskRouter's own settings. The Tasks plugin
 * offers no official way to read its settings, so they are read from its settings file; when that fails, or Tasks
 * is off, TaskRouter falls back to its own rules and says so (a Notice and a problems-panel entry). */

const TASKS_ID = 'obsidian-tasks-plugin';

/** Is the Tasks plugin installed and switched on? */
function tasksPluginOn(app) {
  const p = app.plugins;
  return !!(p && p.enabledPlugins && p.enabledPlugins.has(TASKS_ID) && p.plugins && p.plugins[TASKS_ID]);
}

/**
 * The Tasks plugin's settings that matter here: { globalFilter, dateFormat: 'emoji' | 'dataview' }.
 * A missing settings file means Tasks still has its defaults (no filter, emoji). Throws when the file can't be read.
 */
async function readTasksSettings(app) {
  const path = `${app.vault.configDir}/plugins/${TASKS_ID}/data.json`;
  if (!(await app.vault.adapter.exists(path))) return { globalFilter: '', dateFormat: 'emoji' };
  const data = JSON.parse(await app.vault.adapter.read(path));
  if (!data || typeof data !== 'object') throw new Error('unexpected settings');
  const gf = data.globalFilter == null ? '' : data.globalFilter;
  if (typeof gf !== 'string') throw new Error('unexpected global filter');
  return { globalFilter: gf.trim(), dateFormat: data.taskFormat === 'dataview' ? 'dataview' : 'emoji' };
}

/** Holds the rules in use and refreshes the Tasks plugin's copy. */
class TaskRouterRules {
  constructor(plugin) {
    this.plugin = plugin;
    this.tasks = null; // the Tasks plugin's settings, when read
    this.problem = ''; // why the Tasks plugin's rules aren't used although chosen, or ''
  }

  async refresh() {
    const { app, settings } = this.plugin;
    const before = this.problem;
    this.problem = '';
    this.tasks = null;
    if (settings.rulesFrom === 'tasks') {
      if (!tasksPluginOn(app)) this.problem = 'The Tasks plugin is off or not installed, so TaskRouter is using its own task rules.';
      else {
        try {
          this.tasks = await readTasksSettings(app);
        } catch (e) {
          this.problem = "The Tasks plugin's settings can't be read, so TaskRouter is using its own task rules.";
        }
      }
    } else if (tasksPluginOn(app)) {
      try {
        this.tasks = await readTasksSettings(app); // shown in the settings for comparison
      } catch (e) {
        /* only for display */
      }
    }
    if (this.problem && this.problem !== before) new Notice(`TaskRouter: ${this.problem}`);
    this.plugin.refreshProblems();
  }

  /** → { taskTag, fromTasks, dateFormat } as used now. */
  current() {
    const s = this.plugin.settings;
    if (s.rulesFrom === 'tasks' && this.tasks && !this.problem) return { taskTag: this.tasks.globalFilter, fromTasks: true, dateFormat: this.tasks.dateFormat };
    return { taskTag: s.taskTag || '', fromTasks: false, dateFormat: s.dateFormat === 'dataview' ? 'dataview' : 'emoji' };
  }
}
