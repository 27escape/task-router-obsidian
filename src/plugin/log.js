/* ---- The move log (spec 8.4) ------------------------------------------------------------------------------------
 * The last 500 moves, kept in the plugin's own folder (not in the notes): source, target, block id, time, device,
 * and the lines before and after, so the last move can be undone while neither note has been edited since.
 * Also the tasks put back by undo, which automatic routing leaves alone until their line changes. */

const TR_LOG_MAX = 500;
const TR_SKIP_MAX = 200;

class MoveLog {
  constructor(plugin) {
    this.plugin = plugin;
    this.moves = []; // newest last: { time, device, source, target, id, tag, original, stub, moved, preview }
    this.skips = []; // { path, key }
  }

  get path() {
    return `${this.plugin.manifest.dir}/move-log.json`;
  }

  async load() {
    try {
      const a = this.plugin.app.vault.adapter;
      if (!(await a.exists(this.path))) return;
      const d = JSON.parse(await a.read(this.path));
      this.moves = Array.isArray(d.moves) ? d.moves.slice(-TR_LOG_MAX) : [];
      this.skips = Array.isArray(d.skips) ? d.skips.slice(-TR_SKIP_MAX) : [];
    } catch (e) {
      console.error('TaskRouter: the move log could not be read; starting a new one', e);
    }
  }

  async save() {
    try {
      await this.plugin.app.vault.adapter.write(this.path, JSON.stringify({ moves: this.moves.slice(-TR_LOG_MAX), skips: this.skips.slice(-TR_SKIP_MAX) }, null, 1));
    } catch (e) {
      console.error('TaskRouter: the move log could not be saved', e);
    }
  }

  async add(entry) {
    this.moves.push({ time: new Date().toISOString(), device: this.plugin.device.name, ...entry });
    if (this.moves.length > TR_LOG_MAX) this.moves.splice(0, this.moves.length - TR_LOG_MAX);
    await this.save();
  }

  /** Was this task already shown as a preview (so it isn't logged again on every check)? */
  previewed(source, id) {
    return this.moves.some((m) => m.preview && m.source === source && m.id === id);
  }

  skipped(path, key) {
    return this.skips.some((s) => s.path === path && s.key === key);
  }

  async skip(path, key) {
    this.skips.push({ path, key });
    await this.save();
  }

  /** The last real (not preview) move, or null. */
  lastMove() {
    for (let i = this.moves.length - 1; i >= 0; i--) if (!this.moves[i].preview && !this.moves[i].undone) return this.moves[i];
    return null;
  }

  renamed(from, to) {
    for (const m of this.moves) {
      if (m.source === from) m.source = to;
      if (m.target === from) m.target = to;
    }
    for (const s of this.skips) if (s.path === from) s.path = to;
  }
}
