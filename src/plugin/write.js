/* ---- Writing notes safely (from Neon Work's src/shared/shared-notes.js) ----------------------------------------
 * One write at a time per note. When the note is open in an editor, the change goes through the editor as a
 * minimal edit, so the cursor, focus and undo of someone typing there are kept (a disk write would reload the
 * editor under them); otherwise Obsidian's safe file update (vault.process). */

/** The smallest single change that turns a into b: { from, to, text }. */
function minimalEdit(a, b) {
  let s = 0;
  while (s < a.length && s < b.length && a[s] === b[s]) s++;
  let e = 0;
  while (e < a.length - s && e < b.length - s && a[a.length - 1 - e] === b[b.length - 1 - e]) e++;
  return { from: s, to: a.length - e, text: b.slice(s, b.length - e) };
}

/** The editor showing this note in source or live-preview mode, or null. */
function editorFor(app, file) {
  const leaf = app.workspace.getLeavesOfType('markdown').find((l) => l.view && l.view.file === file && l.view.editor && l.view.getMode() === 'source');
  return leaf ? leaf.view.editor : null;
}

/** Every markdown view showing this note (any mode). */
const viewsOf = (app, path) => app.workspace.getLeavesOfType('markdown').map((l) => l.view).filter((v) => v && v.file && v.file.path === path);

/** The note's current text: the editor's when it is open there (newer than the disk), else the file's. */
async function readNote(app, file) {
  const ed = editorFor(app, file);
  return ed ? ed.getValue() : app.vault.read(file);
}

const trNoteQueue = new Map(); // path → the last pending write
/** Change a note's text with fn(text) → text. Resolves to the new text. */
function writeNote(app, file, fn) {
  const run = () => {
    const ed = editorFor(app, file);
    if (!ed) return app.vault.process(file, fn);
    const old = ed.getValue();
    const next = fn(old);
    if (typeof next !== 'string' || next === old) return old;
    const c = minimalEdit(old, next);
    ed.replaceRange(c.text, ed.offsetToPos(c.from), ed.offsetToPos(c.to));
    return next;
  };
  const p = (trNoteQueue.get(file.path) || Promise.resolve()).catch(() => {}).then(run);
  trNoteQueue.set(file.path, p);
  const done = () => trNoteQueue.get(file.path) === p && trNoteQueue.delete(file.path);
  p.then(done, done);
  return p;
}
