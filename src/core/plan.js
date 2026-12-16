/* ---- Which tasks in a note move, and where (pure; spec 4) --------------------------------------------------------- */

/**
 * The tasks in a note's text that route somewhere, and the ones that can't.
 * ctx: { path, routes, claims, rules } (routes / claims from buildRoutes; rules: { taskTag, fromTasks }).
 * → { moves: [{ i, end, line, key, occurrence, tag, target, id }], ambiguous: [{ i, line, tags }] }
 *   i / end: the task line and its last child line; key: the trimmed task line (how a task is recognised between
 *   checks); id: the block id the task has, or the one a move gives it.
 */
function planNote(text, ctx) {
  const lines = splitLines(text);
  const ignored = ignoredLines(lines);
  const moves = [];
  const ambiguous = [];
  const seen = new Map(); // key → how many times it has come up so far
  for (let i = 0; i < lines.length; i++) {
    if (ignored[i]) continue;
    const t = parseTaskLine(lines[i]);
    if (!t) continue;
    const key = lines[i].trim();
    const occurrence = seen.get(key) || 0;
    seen.set(key, occurrence + 1);
    if (!hasTaskTag(t.body, ctx.rules)) continue;
    const taskTag = taskTagOf(ctx.rules); // never a route, whichever rules are used (spec 3)
    const claimed = lineTags(t.body).filter((tag) => !isTaskTag(tag, taskTag) && ctx.claims.has(tag));
    if (claimed.length === 0) continue;
    const end = childEnd(lines, i);
    if (claimed.length > 1) {
      ambiguous.push({ i, line: lines[i], tags: claimed });
      i = end;
      continue;
    }
    const tag = claimed[0];
    const target = ctx.routes.get(tag);
    // a clashing tag doesn't route (reported as a clash); a task already in its own target stays put
    if (target && target !== ctx.path) {
      const own = splitBody(t.body).blockId;
      moves.push({ i, end, line: lines[i], key, occurrence, tag, target, id: own || blockIdFor(ctx.path, lines[i], occurrence) });
    }
    i = end; // children move with their task: tags on them never count
  }
  return { moves, ambiguous };
}

/** Do two line ranges [a0, a1] and [b0, b1] overlap? */
const rangesMeet = (a0, a1, b0, b1) => a0 <= b1 && b0 <= a1;
