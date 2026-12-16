/* ---- Tags and routes (pure) -----------------------------------------------------------------------------------
 * A route tag is a real tag on the task line (spec 4.3): "#acme" matches; plain "acme", "#acme-old" and "#acmeX"
 * don't. Matching ignores case (spec 3). Routes come from each note's `taskrouter` property: one value or a list,
 * written with or without "#". */

const TR_PROPERTY = 'taskrouter';
// Obsidian's tag characters: letters, numbers, _ - / (a tag can't be only numbers)
const TR_TAG_RE = /(^|[\s([{,;])#([\p{L}\p{N}_\-/\p{Extended_Pictographic}]+)/gu;

/** A tag or property value as compared: no "#", trimmed, lower case. '' when there is nothing usable. */
function normTag(v) {
  return String(v == null ? '' : v)
    .trim()
    .replace(/^#/, '')
    .toLowerCase();
}

/** The tags on a line (after stripInline), lower case, without "#", in order, each once. */
function lineTags(line) {
  const out = [];
  const s = stripInline(line);
  for (const m of s.matchAll(TR_TAG_RE)) {
    const t = m[2].replace(/\/+$/, '').toLowerCase();
    if (t && !/^[\p{N}/_-]+$/u.test(t) && !out.includes(t)) out.push(t);
  }
  return out;
}

/**
 * Does the line carry the task tag? rules: { taskTag, fromTasks }. An empty task tag means every checkbox counts.
 * Our own rule: the tag itself or one nested under it (#task, #task/work). The Tasks plugin's rule: its global
 * filter appears in the text, as Tasks itself matches it (case-sensitive text, which may not be a tag at all).
 */
function hasTaskTag(line, rules) {
  const f = String((rules && rules.taskTag) || '').trim();
  if (!f) return true;
  if (rules.fromTasks) return stripInline(line).includes(f);
  const want = normTag(f);
  return lineTags(line).some((t) => t === want || t.startsWith(want + '/'));
}

/**
 * The task tag as a tag (no "#", lower case), or '' when there is none: our own setting, or the Tasks plugin's global
 * filter when that is a single tag (a filter of plain text such as "TODO" isn't a tag). The task tag, and any tag
 * nested under it, is never a route (spec 3): every task carries it, so claiming it would route every task.
 */
function taskTagOf(rules) {
  const f = String((rules && rules.taskTag) || '').trim();
  if (!f) return '';
  if (rules.fromTasks && !/^#[^\s#]+$/.test(f)) return '';
  return normTag(f);
}

/** Is this tag the task tag, or one nested under it (#task/work)? */
const isTaskTag = (tag, taskTag) => !!taskTag && (tag === taskTag || tag.startsWith(taskTag + '/'));

/**
 * Build the routes from the notes' `taskrouter` values.
 * entries: [{ path, value }] (value: whatever the property holds; notes without it can be left out).
 * → { routes: Map(tag → path) of usable routes, claims: Map(tag → [paths]) of every claim,
 *     clashes: Map(tag → [paths]) of tags claimed by two or more notes, bad: [{ path, value, why }] }
 */
function buildRoutes(entries) {
  const claims = new Map();
  const bad = [];
  for (const { path, value } of entries || []) {
    if (value === undefined) continue;
    const list = Array.isArray(value) ? value : [value];
    if (value === null || list.length === 0) {
      bad.push({ path, value, why: 'empty' });
      continue;
    }
    for (const v of list) {
      if (typeof v !== 'string') {
        bad.push({ path, value: v, why: Array.isArray(v) ? 'a nested list' : v === null ? 'an empty entry' : `a ${typeof v}` });
        continue;
      }
      const t = normTag(v);
      if (!t || /\s/.test(t)) {
        bad.push({ path, value: v, why: t ? 'not a tag (it has spaces)' : 'an empty entry' });
        continue;
      }
      const ps = claims.get(t) || [];
      if (!ps.includes(path)) ps.push(path);
      claims.set(t, ps);
    }
  }
  const routes = new Map();
  const clashes = new Map();
  for (const [t, ps] of claims) {
    if (ps.length > 1) clashes.set(t, ps);
    else routes.set(t, ps[0]);
  }
  return { routes, claims, clashes, bad };
}

/** The clash notices to show: tags newly clashing, and tags no longer clashing (that still route). */
function clashChanges(before, after) {
  const appeared = [...after.keys()].filter((t) => !before.has(t));
  const cleared = [...before.keys()].filter((t) => !after.has(t));
  return { appeared, cleared };
}
