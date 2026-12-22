/* ---- A linked note's progress, shown beside a task's "->" link (pure; spec 16.7) -----------------------------------
 * Beside every "-> [[link]]", on any line (a task or not). From the note's progress property (setting, default "progress"): 60, "60%" or "3/5"; else, when counting is on,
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

/**
 * Every "-> [[link]]" on a line, task or not (the figure goes after each): [{ linkpath, end }], end being the offset
 * in the line just after the link. Inline code and comments don't count.
 */
function arrowLinks(line) {
  const s = String(line);
  const plain = stripInline(s);
  const re = new RegExp(TR_FOLLOW_ARROW.source, 'gu');
  const out = [];
  let from = 0;
  for (const m of plain.matchAll(re)) {
    let linkpath = m[2] !== undefined ? m[2] : m[3];
    if (m[3] !== undefined) {
      try {
        linkpath = decodeURI(linkpath);
      } catch {
        /* keep it as written */
      }
    }
    linkpath = String(linkpath).trim();
    // the same link in the line as written (stripInline changes lengths, so look it up rather than use m.index)
    const at = s.indexOf(m[1], from);
    if (!linkpath || at < 0) continue;
    from = at + m[1].length;
    out.push({ linkpath, end: from });
  }
  return out;
}
