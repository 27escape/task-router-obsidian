/* ---- Following a linked note's status (pure; spec 16) ------------------------------------------------------------
 * A task line can name the note its work lives in with "->" (or "→") just before a link:
 *   - [ ] Agree renewal terms #task -> [[Globex renewal]] see also [[Contoso pricing]]
 * Only the first link after the arrow counts. When that note has a status property whose value the status map
 * knows, the task's checkbox can follow it: inprogress → [/], done → [x] and so on. Other links are left alone. */

const TR_FOLLOW_ARROW = /(?:->|→)[ \t]*(\[\[([^\]|#^]*)(?:[#^][^\]|]*)?(?:\|[^\]]*)?\]\]|\[[^\]]*\]\(<?([^)>#]*)(?:#[^)>]*)?>?\))/u;

/** The default status map, as the setting shows it. */
const TR_STATUS_MAP_DEFAULT = ['init, created, draft: [ ]', 'inprogress: [/]', 'paused, waiting: [~]', 'done: [x]', 'cancelled: [-]'].join('\n');

/** A status value as compared: trimmed, lower case. A list gives its first entry. */
function normStatus(v) {
  if (Array.isArray(v)) v = v.find((x) => x != null && String(x).trim() !== '');
  return v == null ? '' : String(v).trim().toLowerCase();
}

/**
 * The status map from its setting text: one rule per line, "status, other status: [c]". → Map status → c.
 * Lines that can't be read are skipped (→ bad: their line numbers, counted from 1).
 */
function parseStatusMap(text) {
  const map = new Map();
  const bad = [];
  String(text || '').replace(/\r/g, '').split('\n').forEach((l, n) => {
    if (!l.trim()) return;
    const m = l.match(/^(.+?):\s*\[(.)\]\s*$/u);
    if (!m) return void bad.push(n + 1);
    for (const s of m[1].split(',').map(normStatus).filter(Boolean)) map.set(s, m[2]);
  });
  return { map, bad };
}

/**
 * The note a task line follows: { link: the whole link, linkpath: 'Globex renewal' } or null. The link must come
 * straight after the arrow (spaces allowed); inline code and comments don't count.
 */
function followLink(line) {
  const t = parseTaskLine(line);
  if (!t) return null;
  const m = stripInline(t.body).match(TR_FOLLOW_ARROW);
  if (!m) return null;
  let linkpath = m[2] !== undefined ? m[2] : m[3];
  if (m[3] !== undefined) {
    try {
      linkpath = decodeURI(linkpath);
    } catch {
      /* keep it as written */
    }
  }
  linkpath = String(linkpath).trim();
  return linkpath ? { link: m[1], linkpath } : null;
}

/** The task line with another checkbox character (the line as it was when it isn't a task line). */
function setCheckbox(line, c) {
  const s = String(line);
  const q = quotePrefix(s);
  return q + s.slice(q.length).replace(/^([ \t]*(?:[-*+]|\d+[.)]) \[).(\] )/u, `$1${c}$2`);
}

/**
 * The task lines in a note that follow a note. ctx: { rules, resolve(linkpath) → path or null }.
 * → [{ i, line, target, status: the checkbox character now }]
 */
function followTasks(text, ctx) {
  const lines = splitLines(text);
  const ignored = ignoredLines(lines);
  const out = [];
  lines.forEach((l, i) => {
    if (ignored[i]) return;
    const t = parseTaskLine(l);
    if (!t || !hasTaskTag(t.body, ctx.rules)) return;
    const f = followLink(l);
    if (!f) return;
    const target = ctx.resolve(f.linkpath);
    if (target) out.push({ i, line: l, target, status: t.status });
  });
  return out;
}

/**
 * Set the checkbox of the tasks in a note that follow `target` to c. only(task): which of them to change (all
 * when left out). → { text, changed: how many lines changed }. The text comes back as it was when none change.
 */
function followUpdate(text, target, c, ctx, only = null) {
  const lines = splitLines(text);
  let changed = 0;
  for (const f of followTasks(text, ctx)) {
    if (f.target !== target || f.status === c || (only && !only(f))) continue;
    lines[f.i] = setCheckbox(lines[f.i], c);
    changed++;
  }
  if (!changed) return { text, changed };
  const crlf = /\r\n/.test(String(text));
  return { text: lines.join(crlf ? '\r\n' : '\n'), changed };
}

/** Statuses that changed between two maps of path → status: [{ path, from, to }] (paths in both, values differ). */
function statusChanges(before, after) {
  const out = [];
  for (const [path, to] of after) {
    if (!before.has(path)) continue;
    const from = before.get(path);
    if (from !== to) out.push({ path, from, to });
  }
  return out;
}

/** The status map as rows, in order, one per status: [{ status, c }]. */
function statusMapRows(text) {
  return [...parseStatusMap(text).map].map(([status, c]) => ({ status, c }));
}

/** Rows back to the setting's text: statuses with the same checkbox share a line, in the order they first come. */
function formatStatusMap(rows) {
  const groups = new Map(); // checkbox → statuses
  const seen = new Set(); // a status listed twice: the first counts
  for (const r of rows) {
    const st = normStatus(r.status);
    if (!st || seen.has(st) || typeof r.c !== 'string' || r.c.length !== 1) continue;
    seen.add(st);
    if (!groups.has(r.c)) groups.set(r.c, []);
    groups.get(r.c).push(st);
  }
  return [...groups].map(([c, st]) => `${st.join(', ')}: [${c}]`).join('\n');
}
