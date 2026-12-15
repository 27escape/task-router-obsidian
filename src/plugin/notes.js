/* ---- What's new: the release notes inside the plugin --------------------------------------------------------------
 * TR_VERSION and TR_NOTES ([{ version, md, url }], newest first) are written into main.js by tools/build.mjs from the
 * manifest and docs/release-notes/. Between releases the build is <next>-beta.<N> (tools/version.mjs), so each new
 * development build counts as an update too. After an update (the installed version is newer than the last notes
 * announced, kept in the synced setting notesSeen), a Notice says so once Obsidian has loaded, and clicking it opens
 * What's new. Not a window of its own: TaskRouter works in the background, and windows from several plugins at
 * start-up stack up in front of you. The command Show release notes opens it at any time. A fresh install has
 * nothing new to show. */

/** The notes in this build ([] when there are none). */
const notesList = () => (typeof TR_NOTES === 'object' && Array.isArray(TR_NOTES) ? TR_NOTES : []);
const notesVersion = () => (typeof TR_VERSION === 'string' ? TR_VERSION : '');

/** Compare two versions part by part as numbers (1.10.0 is newer than 1.9.0): negative, 0 or positive. */
// the same rule as cmpVersion in tools/release-notes.mjs (the build's copy): change both together
function notesCmp(a, b) {
  // X.Y.Z or X.Y.Z-beta.N (a development build): a beta is older than its release, beta.8 newer than beta.7
  const parse = (v) => {
    const [main, pre] = String(v || '').split('-');
    return { p: main.split('.').map((x) => parseInt(x, 10) || 0), beta: pre === undefined ? null : parseInt(pre.replace(/^\D*/, ''), 10) || 0 };
  };
  const x = parse(a);
  const y = parse(b);
  for (let i = 0; i < Math.max(x.p.length, y.p.length); i++) if ((x.p[i] || 0) !== (y.p[i] || 0)) return (x.p[i] || 0) - (y.p[i] || 0);
  if (x.beta === null || y.beta === null) return (x.beta === null ? 1 : 0) - (y.beta === null ? 1 : 0);
  return x.beta - y.beta;
}

/** A version without its beta: 0.2.0-beta.3 → 0.2.0. */
const notesBase = (v) => String(v || '').split('-')[0];

/** The label after a release's button when it is the installed one: ' (yours)', or ' (yours, beta 3)'. */
function notesYours(version, installed) {
  if (notesBase(installed) !== version) return '';
  const beta = String(installed).split('-')[1];
  return beta ? ` (yours, beta ${beta.replace(/^\D*/, '')})` : ' (yours)';
}

/** Something new: the installed version is newer than the last notes opened (or none were ever opened). */
const notesNew = (installed, seen) => !!installed && (!seen || notesCmp(installed, seen) > 0);

/** Where the window opens: the installed version's notes, else the newest it has ('' with none). */
const notesStart = (notes, installed) => (notes.some((n) => n.version === notesBase(installed)) ? notesBase(installed) : (notes[0] && notes[0].version) || '');

class WhatsNewModal extends Modal {
  constructor(app, plugin) {
    super(app);
    this.plugin = plugin;
  }

  onOpen() {
    this.titleEl.setText('What’s new in TaskRouter');
    this.contentEl.addClass('task-router-modal', 'task-router-notes');
    this.show(notesStart(notesList(), notesVersion()));
    this.plugin.markNotesSeen();
  }

  async show(version) {
    const el = this.contentEl;
    el.empty();
    const notes = notesList();
    const n = notes.find((x) => x.version === version);
    if (!n) {
      el.createEl('p', { text: 'This build carries no release notes.' });
      return;
    }
    const nav = el.createDiv('task-router-notes-nav');
    for (const x of notes) {
      const b = nav.createEl('button', { text: `${x.version}${notesYours(x.version, notesVersion())}` });
      if (x.version === version) b.addClass('mod-cta');
      b.addEventListener('click', () => this.show(x.version));
    }
    const md = el.createDiv('task-router-notes-body');
    try {
      await MarkdownRenderer.render(this.app, n.md, md, '', this.plugin);
    } catch {
      md.setText(n.md);
    }
    const foot = el.createEl('p', { cls: 'task-router-note' });
    foot.createEl('a', { text: 'All the releases on GitHub', attr: { href: 'https://github.com/27escape/task-router-obsidian/releases', target: '_blank', rel: 'noopener' } });
  }

  onClose() {
    this.contentEl.empty();
  }
}

Object.assign(TaskRouterPlugin.prototype, {
  /** After an update, once Obsidian has loaded: a Notice that opens What's new when clicked. Shown once per update. */
  maybeShowNotes() {
    const v = notesVersion();
    if (!notesList().length || !notesNew(v, this.settings.notesSeen)) return;
    const n = new Notice(`TaskRouter updated to ${v}. Click to see what’s new.`, 15000);
    const el = n && (n.noticeEl || n.containerEl);
    if (el && el.addEventListener) el.addEventListener('click', () => this.openReleaseNotes());
    this.markNotesSeen();
  },

  openReleaseNotes() {
    new WhatsNewModal(this.app, this).open();
  },

  /** The notes have been announced or opened: remember the installed version (never going backwards). */
  async markNotesSeen() {
    const v = notesVersion();
    if (!notesNew(v, this.settings.notesSeen)) return;
    this.settings.notesSeen = v;
    await this.saveSettings();
  },
});
