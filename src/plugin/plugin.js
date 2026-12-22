/* ---- The plugin: settings, start-up, routes and commands --------------------------------------------------------
 * Other files add methods with Object.assign(TaskRouterPlugin.prototype, { … }): watch.js (when to move),
 * move.js (moving, undo), problems.js (the problems panel and status), settings.js (the settings page). */

const TR_DEFAULTS = {
  rulesFrom: 'own', // 'tasks' | 'own' (first run: 'tasks' when the Tasks plugin is on)
  taskTag: '',
  dateFormat: 'emoji', // 'emoji' | 'dataview'
  heading: 'Tasks',
  stubPrefix: '↪',
  linkBack: true,
  quiet: 15,
  openQuiet: 60,
  startupPause: 30,
  excluded: [],
  primary: null, // { id, name } of the primary router
  preview: true,
  firstRunDone: false,
  follow: false, // tasks with "-> [[note]]" follow that note's status (spec 16)
  statusProperty: 'status',
  statusMap: TR_STATUS_MAP_DEFAULT,
  showProgress: true, // a figure beside a "->" link: the note's progress, or its checkboxes counted (spec 16.7)
  progressProperty: 'progress',
  progressCount: true,
  notesSeen: '', // the last version whose release notes were opened (What's new, notes.js)
};
const TR_TIMES = [15, 30, 45, 60];
const TR_TICK_MS = 5000;

class TaskRouterPlugin extends ObsidianPlugin {
  async onload() {
    await this.loadSettings();
    this.device = thisDevice(this.app);
    this.log = new MoveLog(this);
    await this.log.load();
    this.rules = new TaskRouterRules(this);
    this.routes = buildRoutes([]);
    this.ready = false;
    this.ambiguous = new Map(); // path → [{ i, line, tags }]
    this.failed = []; // { time, source, target, message }
    this.initWatch();
    this.initFollow();
    this.initProgress();

    this.registerView(TR_PROBLEMS_VIEW, (leaf) => new ProblemsView(leaf, this));
    this.addSettingTab(new TaskRouterSettingTab(this.app, this));
    this.addRibbonIcon('route', 'TaskRouter: show problems', () => this.showProblems());
    if (!Platform.isMobile) {
      this.statusEl = this.addStatusBarItem();
      this.statusEl.addClass('task-router-status', 'mod-clickable');
      this.registerDomEvent(this.statusEl, 'click', () => this.showProblems());
    }
    this.addCommands();

    this.app.workspace.onLayoutReady(() => this.afterLayout());
  }

  onunload() {
    this.ready = false;
    if (this.readyTimer) window.clearTimeout(this.readyTimer);
    if (this.routesTimer) window.clearTimeout(this.routesTimer);
    if (this.progressTimer) window.clearTimeout(this.progressTimer);
  }

  async loadSettings() {
    const saved = (await this.loadData()) || {};
    this.settings = Object.assign({}, TR_DEFAULTS, saved);
    if (!Object.keys(saved).length) this.settings.notesSeen = notesVersion(); // a fresh install: nothing new to show
    for (const k of ['quiet', 'openQuiet', 'startupPause']) if (!TR_TIMES.includes(Number(this.settings[k]))) this.settings[k] = TR_DEFAULTS[k];
    // one folder per entry (0.2.1): older settings could hold "a, b" or several lines in one entry (folders.js)
    const excluded = migrateFolders(this.settings.excluded, (p) => isFolder(this.app, p));
    const migrated = JSON.stringify(excluded) !== JSON.stringify(this.settings.excluded);
    this.settings.excluded = excluded;
    if (typeof this.settings.statusMap !== 'string') this.settings.statusMap = TR_STATUS_MAP_DEFAULT;
    if (migrated && Object.keys(saved).length) await this.saveSettings();
  }

  async saveSettings() {
    await this.saveData(this.settings);
  }

  /** Another device changed the settings (they sync with the vault): use them. */
  async onExternalSettingsChange() {
    await this.loadSettings();
    await this.rules.refresh();
    this.rebuildRoutes(false);
  }

  /** Is this device the primary router? */
  isPrimary() {
    return !!(this.settings.primary && this.settings.primary.id === this.device.id);
  }

  async makePrimary() {
    this.settings.primary = { id: this.device.id, name: this.device.name };
    await this.saveSettings();
    new Notice(`TaskRouter: ${this.device.name} is now the primary router.`);
  }

  async afterLayout() {
    this.laidOut = true;
    await this.firstRun();
    this.maybeShowNotes();
    this.baselineOpenNotes(); // typing during the start-up pause still counts as typed here
    // routes straight away (the commands work from now on); rebuilt whenever Obsidian finishes indexing changes.
    // Obsidian's first "resolved" can come before this point, so the start-up pause doesn't wait for it (spec 6).
    await this.rules.refresh();
    this.rebuildRoutes(false);
    this.registerEvent(this.app.metadataCache.on('resolved', () => this.routesSoon()));
    this.readyTimer = window.setTimeout(() => this.becomeReady(), this.settings.startupPause * 1000);
  }

  async becomeReady() {
    this.readyTimer = null;
    if (this.ready) return;
    await this.rules.refresh();
    this.routes.clashes = new Map(); // so every clash gets its Notice, once the vault has settled
    this.rebuildRoutes(true);
    this.ready = true;
    await this.startFollow();
    this.registerInterval(window.setInterval(() => this.tick(), TR_TICK_MS));
    this.registerInterval(window.setInterval(() => this.rules.refresh(), 2 * 60 * 1000));
  }

  /** First run: task rules from Tasks when it is on, the templates folders excluded, preview mode on. */
  async firstRun() {
    if (this.settings.firstRunDone) return;
    this.settings.rulesFrom = tasksPluginOn(this.app) ? 'tasks' : 'own';
    for (const f of templateFolders(this.app)) if (!this.settings.excluded.includes(f)) this.settings.excluded.push(f);
    this.settings.preview = true;
    this.settings.firstRunDone = true;
    await this.saveSettings();
  }

  /** Is this note in an excluded folder (or not a Markdown note)? */
  isExcluded(path) {
    if (!/\.md$/i.test(path)) return true;
    return !!coveringFolder(this.settings.excluded.map(cleanFolder).filter(Boolean), path);
  }

  /** For tests: the folder that already excludes this one (folders.js). */
  coveringFolder(path) {
    return coveringFolder(this.settings.excluded, cleanFolder(path));
  }

  /** Rebuild the routes from every note's taskrouter property; notify about clashes that appeared or cleared. */
  rebuildRoutes(notify = true) {
    const entries = [];
    for (const f of this.app.vault.getMarkdownFiles()) {
      const fm = (this.app.metadataCache.getFileCache(f) || {}).frontmatter;
      if (fm && Object.prototype.hasOwnProperty.call(fm, TR_PROPERTY)) entries.push({ path: f.path, value: fm[TR_PROPERTY] });
    }
    const before = this.routes.clashes;
    this.routes = buildRoutes(entries);
    if (notify) {
      const ch = clashChanges(before, this.routes.clashes);
      for (const t of ch.appeared) {
        const names = this.routes.clashes.get(t).map((p) => noteName(p)).join(' and ');
        new Notice(`TaskRouter: #${t} is claimed by ${names}, so tasks tagged #${t} won't move until only one note claims it.`);
      }
      for (const t of ch.cleared) if (this.routes.routes.has(t)) new Notice(`TaskRouter: #${t} now routes to ${noteName(this.routes.routes.get(t))}.`);
    }
    this.refreshProblems();
  }

  /** Rebuild the routes a moment after properties change (many changes at once rebuild once). */
  routesSoon() {
    if (!this.laidOut) return;
    if (this.routesTimer) window.clearTimeout(this.routesTimer);
    this.routesTimer = window.setTimeout(() => {
      this.routesTimer = null;
      this.rebuildRoutes(this.ready); // no clash Notices during the start-up pause
    }, 1000);
  }

  addCommands() {
    this.addCommand({ id: 'route-note-now', name: 'Route tasks in this note now', checkCallback: (check) => {
      const f = this.app.workspace.getActiveFile();
      if (!f || f.extension !== 'md') return false;
      if (!check) this.routeNoteNow(f);
      return true;
    } });
    this.addCommand({ id: 'route-vault', name: 'Route tasks in the whole vault', callback: () => this.routeVault() });
    this.addCommand({ id: 'show-problems', name: 'Show problems', callback: () => this.showProblems() });
    this.addCommand({ id: 'show-log', name: 'Show move log', callback: () => new MoveLogModal(this.app, this).open() });
    this.addCommand({ id: 'undo-last-move', name: 'Undo last move', callback: () => this.undoLast() });
    this.addCommand({ id: 'follow-note-now', name: 'Bring tasks in this note up to date with their linked notes', checkCallback: (check) => {
      const f = this.app.workspace.getActiveFile();
      if (!f || f.extension !== 'md') return false;
      if (!check) this.followNoteNow(f);
      return true;
    } });
    this.addCommand({ id: 'show-release-notes', name: 'Show release notes', callback: () => this.openReleaseNotes() });
    this.addCommand({ id: 'make-primary', name: 'Make this device the primary router', callback: () => this.makePrimary() });
  }
}

/** A note's name for messages: its file name without the folder and .md. */
const noteName = (path) => String(path).split('/').pop().replace(/\.md$/i, '');

/** The templates folders in use: Obsidian's core Templates plugin and Templater. */
function templateFolders(app) {
  const out = [];
  try {
    const core = app.internalPlugins && app.internalPlugins.getPluginById && app.internalPlugins.getPluginById('templates');
    const f = core && core.enabled && core.instance && core.instance.options && core.instance.options.folder;
    if (f) out.push(String(f).replace(/^\/+|\/+$/g, ''));
  } catch {
    /* not available */
  }
  try {
    const t = app.plugins && app.plugins.plugins && app.plugins.plugins['templater-obsidian'];
    const f = t && t.settings && t.settings.templates_folder;
    if (f) out.push(String(f).replace(/^\/+|\/+$/g, ''));
  } catch {
    /* not available */
  }
  return [...new Set(out.filter(Boolean))];
}
