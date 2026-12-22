/* ---- A linked note's progress, shown beside a task's "->" link (pure; spec 16.7) -----------------------------------
 * From the note's progress property (setting, default "progress"): 60, "60%" or "3/5"; else, when counting is on,
 * from the note's own checkboxes: done of all but cancelled, "4/7". Shown only, never written into a note. */

/** A whole-number percentage, or '' when out of range. */
const progressPct = (n) => (Number.isFinite(n) && n >= 0 && n <= 100 ? `${Math.round(n)}%` : '');

/** The progress property's value as shown: 60 or "60%" → "60%", "3/5" → "3/5"; anything else → ''. */
function progressText(value) {
  if (Array.isArray(value)) value = value[0];
  if (value == null || value === '') return '';
  if (typeof value === 'number') return progressPct(value);
  const s = String(value).trim();
  let m = s.match(/^(\d+(?:\.\d+)?)\s*%?$/);
  if (m) return progressPct(Number(m[1]));
  m = s.match(/^(\d+)\s*\/\s*(\d+)$/);
  if (m && Number(m[2]) > 0 && Number(m[1]) <= Number(m[2])) return `${Number(m[1])}/${Number(m[2])}`;
  return '';
}

/** Checkbox characters → "done/total" ([x] or [X] done; [-] cancelled, left out of both), or '' with none. */
function checkboxProgress(chars) {
  let done = 0;
  let total = 0;
  for (const c of chars || []) {
    if (c === '-') continue;
    total++;
    if (c === 'x' || c === 'X') done++;
  }
  return total ? `${done}/${total}` : '';
}

/** Where a task line's followed link ends (offset in the line), or -1: the progress goes just after it. */
function followLinkEnd(line) {
  const f = followLink(line);
  if (!f) return -1;
  const s = String(line);
  const arrow = s.search(/->|→/);
  const at = s.indexOf(f.link, arrow < 0 ? 0 : arrow);
  return at < 0 ? -1 : at + f.link.length;
}
