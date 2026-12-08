/* ---- The text changes a move makes (pure; spec 5.5 and 8.1) ----------------------------------------------------
 * Each takes a note's text and returns the new text, or the same text when there is nothing to do, so each step
 * can run again safely after an interruption. */

/** Does the text already hold a line ending in this block id? */
function hasBlockId(text, id) {
  const esc = String(id).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`\\s\\^${esc}\\s*$`, 'm').test(String(text));
}

/** The index of the line ending in this block id, outside ignored lines, or -1. */
function lineWithId(lines, id, ignored) {
  const esc = String(id).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(`\\s\\^${esc}\\s*$`);
  return lines.findIndex((l, i) => !(ignored && ignored[i]) && parseTaskLine(l) && re.test(l));
}

/**
 * Step 1: give the task its block id. The task is found by its line (key) and which occurrence of it it is.
 * Returns the text unchanged when the line isn't there (it changed: the move is dropped) or already has an id.
 */
function addBlockId(text, key, occurrence, id) {
  const lines = splitLines(text);
  const ignored = ignoredLines(lines);
  let n = 0;
  for (let i = 0; i < lines.length; i++) {
    if (ignored[i] || lines[i].trim() !== key) continue;
    if (n++ !== occurrence) continue;
    lines[i] = withBlockId(lines[i], id);
    return lines.join('\n');
  }
  return text;
}

/** The index of the Tasks heading (a level-2 heading with this text, ignoring case and trailing spaces), or -1. */
function findHeading(lines, heading, ignored) {
  const want = String(heading || 'Tasks').trim().toLowerCase();
  return lines.findIndex((l, i) => !ignored[i] && /^##\s+/.test(l) && !/^###/.test(l) && l.replace(/^##\s+/, '').trim().toLowerCase() === want);
}

/**
 * Step 2: put the task's lines into the target note, newest first under the Tasks heading (spec 5.5):
 * - the section has a list → before its first top-level item (intro text or a query block above it stays put);
 * - no list → at the end of the section, before the next heading;
 * - no heading → "## <heading>" added at the end of the note, the task under it.
 * Unchanged when a line with this block id is already there (another device, or an interrupted move, put it there).
 */
function insertTask(text, taskLines, heading, id) {
  const src = String(text == null ? '' : text);
  if (id && hasBlockId(src, id)) return src;
  const lines = splitLines(src);
  const ignored = ignoredLines(lines);
  const h = findHeading(lines, heading, ignored);
  if (h < 0) {
    while (lines.length && lines[lines.length - 1].trim() === '') lines.pop();
    const head = `## ${String(heading || 'Tasks').trim()}`;
    const out = lines.length ? [...lines, '', head, '', ...taskLines] : [head, '', ...taskLines];
    return out.join('\n') + '\n';
  }
  let end = lines.length; // the section ends at the next heading of level 1 or 2
  for (let i = h + 1; i < lines.length; i++) {
    if (!ignored[i] && /^#{1,2}\s/.test(lines[i])) {
      end = i;
      break;
    }
  }
  for (let i = h + 1; i < end; i++) {
    if (!ignored[i] && /^([-*+]|\d+[.)])\s/.test(lines[i])) {
      lines.splice(i, 0, ...taskLines);
      return lines.join('\n');
    }
  }
  let at = end; // no list: after the section's last non-blank line
  while (at > h + 1 && lines[at - 1].trim() === '') at--;
  const after = end < lines.length ? [''] : [];
  lines.splice(at, end - at, '', ...taskLines, ...after);
  return lines.join('\n');
}

/**
 * Step 3: replace the task with this block id (and its children) by its stub.
 * makeStub(taskLine) → the stub line. Unchanged when no task line ends in that id (already stubbed, or edited).
 */
function replaceWithStub(text, id, makeStub) {
  const lines = splitLines(text);
  const ignored = ignoredLines(lines);
  const i = lineWithId(lines, id, ignored);
  if (i < 0) return text;
  const end = childEnd(lines, i);
  lines.splice(i, end - i + 1, makeStub(lines[i]));
  return lines.join('\n');
}

/** The task with this block id and its child lines, or null. */
function taskBlock(text, id) {
  const lines = splitLines(text);
  const i = lineWithId(lines, id, ignoredLines(lines));
  return i < 0 ? null : lines.slice(i, childEnd(lines, i) + 1);
}

/**
 * Replace a run of lines (exactly as given) with others; null when the run isn't there (it was edited). Used by undo.
 */
function replaceRun(text, run, by) {
  const lines = splitLines(text);
  for (let i = 0; i + run.length <= lines.length; i++) {
    if (run.every((l, k) => lines[i + k] === l)) {
      lines.splice(i, run.length, ...by);
      return lines.join('\n');
    }
  }
  return null;
}
