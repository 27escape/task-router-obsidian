/* ---- Lines: which lines of a note can be read, and what a task line looks like (pure) ---------------------------
 * Never read (spec 10): the properties block at the top, fenced code blocks (``` or ~~~, also inside callouts),
 * %% comments %% and <!-- HTML comments --> (both may span lines). Inline code and inline comments are removed
 * from a line before its tags are read (see tags.js). */

/** A note's text as lines, without \r. */
const splitLines = (text) => String(text == null ? '' : text).replace(/\r/g, '').split('\n');

/** The callout / quote prefix of a line ("> ", "> > "), or ''. */
function quotePrefix(line) {
  const m = String(line).match(/^(\s*(?:>\s?)+)/);
  return m ? m[1] : '';
}

/**
 * For each line, true when it can't hold a task: inside the properties block, a fenced code block, or a
 * comment that spans lines. A line that only starts or ends a comment is still read (its inline part is
 * removed by stripInline).
 */
function ignoredLines(lines) {
  const out = new Array(lines.length).fill(false);
  let i = 0;
  if (lines[0] !== undefined && lines[0].trim() === '---') {
    const end = lines.findIndex((l, n) => n > 0 && /^(---|\.\.\.)\s*$/.test(l));
    if (end > 0) {
      for (; i <= end; i++) out[i] = true;
    }
  }
  let fence = null; // the fence characters that opened the code block (``` or ~~~, possibly longer)
  let pct = false; // inside %% … %%
  let html = false; // inside <!-- … -->
  for (; i < lines.length; i++) {
    const body = lines[i].slice(quotePrefix(lines[i]).length);
    if (fence) {
      out[i] = true;
      const close = body.match(/^\s*(`{3,}|~{3,})\s*$/);
      if (close && close[1][0] === fence[0] && close[1].length >= fence.length) fence = null;
      continue;
    }
    if (pct || html) {
      out[i] = true;
      if (pct && body.includes('%%')) pct = (body.split('%%').length - 1) % 2 === 0;
      if (html && body.includes('-->')) html = body.lastIndexOf('<!--') > body.lastIndexOf('-->');
      continue;
    }
    const open = body.match(/^\s*(`{3,}|~{3,})/);
    if (open) {
      out[i] = true;
      fence = open[1];
      continue;
    }
    // a comment opened on this line and not closed on it carries on to the next lines
    if ((body.split('%%').length - 1) % 2 === 1) pct = true;
    if (body.lastIndexOf('<!--') > body.lastIndexOf('-->')) html = true;
  }
  return out;
}

/** The line with inline code, inline %% comments %% and inline <!-- comments --> taken out (for reading tags). */
function stripInline(line) {
  return String(line)
    .replace(/(`+)[\s\S]*?\1/g, ' ')
    .replace(/%%[\s\S]*?(%%|$)/g, ' ')
    .replace(/<!--[\s\S]*?(-->|$)/g, ' ');
}

/** Indent width: a tab counts as 4. */
const indentWidth = (s) => String(s).replace(/\t/g, '    ').length;

/**
 * A checkbox line: { quote, indent, marker, status, body } or null. Any status character counts (spec 4).
 * quote: the callout / quote prefix; indent: the whitespace after it; marker: "-", "*", "+" or "1." / "1)".
 */
function parseTaskLine(line) {
  const s = String(line);
  const quote = quotePrefix(s);
  const m = s.slice(quote.length).match(/^([ \t]*)([-*+]|\d+[.)]) \[(.)\] +(\S.*)$/u);
  if (!m) return null;
  return { quote, indent: m[1], marker: m[2], status: m[3], body: m[4].replace(/\s+$/, '') };
}

/**
 * The child lines of the task at index i: the lines after it, in the same callout, indented further than the
 * task. Blank lines inside the children are kept; trailing blank lines are not. → index of the last child, or i.
 */
function childEnd(lines, i) {
  const t = parseTaskLine(lines[i]);
  if (!t) return i;
  const base = indentWidth(t.indent);
  let last = i;
  for (let j = i + 1; j < lines.length; j++) {
    const l = lines[j];
    const q = quotePrefix(l);
    if (q.replace(/\s/g, '') !== t.quote.replace(/\s/g, '')) break;
    const rest = l.slice(q.length);
    if (rest.trim() === '') continue; // a blank line: a child only if a deeper line follows
    if (indentWidth(rest.match(/^[ \t]*/)[0]) <= base) break;
    last = j;
  }
  return last;
}

/** Remove `cut` indent width from the start of s (spaces and tabs), keeping any deeper indentation. */
function outdent(s, cut) {
  let w = 0;
  let k = 0;
  while (k < s.length && w < cut && (s[k] === ' ' || s[k] === '\t')) {
    w += s[k] === '\t' ? 4 : 1;
    k++;
  }
  return s.slice(k);
}
