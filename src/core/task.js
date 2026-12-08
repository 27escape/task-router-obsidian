/* ---- One task: its parts, its stub and the line it becomes in the target note (pure) ----------------------------
 * A task's body (after "- [ ] ") is: the description (text and tags), then the Tasks metadata (dates, priority,
 * recurrence …), then an optional block id (^abc). The Tasks plugin only reads metadata at the end of the line, so
 * anything added to the task (the link back, the created date) goes at the start of the metadata (spec 5.4). */

// the Tasks plugin's emoji signifiers (some with an optional variation selector)
const TR_TASKS_EMOJI = ['📅', '⏳', '⌛', '🛫', '➕', '✅', '❌', '🔁', '⏫', '🔼', '🔽', '🔺', '⏬', '🆔', '⛔', '🏁'];
// the Tasks plugin's Dataview-format fields: [due:: 2026-12-12] or (due:: 2026-12-12)
const TR_DV_FIELD = /[[(](?:created|due|scheduled|start|completion|cancelled|priority|repeat|id|dependsOn|onCompletion)::[^\])]*[\])]/giu;
const TR_BLOCK_ID = /\s\^([A-Za-z0-9-]+)\s*$/;
const TR_ID_PREFIX = 'tr-';

/** { text: body without its block id, blockId: 'abc' or '', metaStart: where the metadata starts in text } */
function splitBody(body) {
  let text = String(body || '').replace(/\s+$/, '');
  let blockId = '';
  const b = (' ' + text).match(TR_BLOCK_ID);
  if (b) {
    blockId = b[1];
    text = (' ' + text).slice(0, b.index).slice(1).replace(/\s+$/, '');
  }
  let metaStart = text.length;
  for (const e of TR_TASKS_EMOJI) {
    const i = text.indexOf(e);
    if (i >= 0 && i < metaStart) metaStart = i;
  }
  TR_DV_FIELD.lastIndex = 0;
  const dv = TR_DV_FIELD.exec(text);
  if (dv && dv.index < metaStart) metaStart = dv.index;
  TR_DV_FIELD.lastIndex = 0;
  return { text, blockId, metaStart };
}

/** Does the task already have a created date (➕ or created::)? */
function hasCreated(body) {
  return /➕\s*\d{4}-\d{2}-\d{2}/u.test(body) || /[[(]created::/iu.test(body);
}

/** The created date as the chosen format writes it: 'emoji' → ➕ 2026-12-08, 'dataview' → [created:: 2026-12-08]. */
const createdToken = (date, format) => (format === 'dataview' ? `[created:: ${date}]` : `➕ ${date}`);

/** The description the stub shows: no tags, no metadata, no block id; '' becomes 'task'. */
function stubText(body) {
  const { text, metaStart } = splitBody(body);
  const d = text
    .slice(0, metaStart)
    .replace(TR_DV_FIELD, ' ')
    .replace(TR_TAG_RE, (m, pre) => pre)
    .replace(/\s+/g, ' ')
    .trim();
  return d || 'task';
}

/** A short, stable hash (FNV-1a, 32 bit). */
function fnv1a(s) {
  let h = 0x811c9dc5;
  for (const ch of String(s)) {
    const c = ch.codePointAt(0);
    h ^= c & 0xff;
    h = Math.imul(h, 0x01000193) >>> 0;
    if (c > 0xff) {
      h ^= c >>> 8;
      h = Math.imul(h, 0x01000193) >>> 0;
    }
  }
  return h >>> 0;
}

/**
 * The block id a move gives the task when it has none (spec 5.1): derived from the source note, the task line
 * and which occurrence of that line it is, so two devices moving the same task make the same id.
 */
function blockIdFor(path, line, occurrence = 0) {
  const n = fnv1a(`${path}\n${String(line).trim()}\n${occurrence}`) % 36 ** 6;
  return TR_ID_PREFIX + n.toString(36).padStart(6, '0');
}

/** Is this a block id TaskRouter made (and so not kept on the stub)? */
const isOwnId = (id) => String(id || '').startsWith(TR_ID_PREFIX);

/** The task line with a block id at the end (the line as it was when it already has one). */
function withBlockId(line, id) {
  const s = String(line).replace(/\s+$/, '');
  return /\s\^[A-Za-z0-9-]+$/.test(s) ? s : `${s} ^${id}`;
}

/**
 * The task's body in the target note. opts: { backlink: '[[2026-W50]]' or '', created: '➕ 2026-12-08' or '', id }.
 * The link back and the created date go where the metadata starts; the block id goes at the end.
 */
function movedBody(body, opts) {
  const { text, blockId, metaStart } = splitBody(body);
  const head = text.slice(0, metaStart).replace(/\s+$/, '');
  const meta = text.slice(metaStart).trim();
  const parts = [head];
  if (opts.backlink) parts.push(`(from ${opts.backlink})`);
  if (opts.created && !hasCreated(body)) parts.push(opts.created);
  if (meta) parts.push(meta);
  parts.push(`^${blockId || opts.id}`);
  return parts.filter(Boolean).join(' ');
}

/**
 * The lines the task becomes in the target note: "- [s] body" and its children, without any callout prefix,
 * the children indented relative to the task (spec 5.3, 5.4).
 * lines: the task line and its child lines as in the source; opts: as movedBody.
 */
function movedLines(lines, opts) {
  const t = parseTaskLine(lines[0]);
  const cut = indentWidth(t.indent);
  const out = [`- [${t.status}] ${movedBody(t.body, opts)}`];
  for (const l of lines.slice(1)) {
    const rest = l.slice(quotePrefix(l).length);
    out.push(rest.trim() === '' ? '' : outdent(rest, cut));
  }
  return out;
}

/**
 * The stub that replaces the task and its children (spec 5.2): same callout prefix, indent and list marker, then
 * the prefix and the link. A block id the task had before it moved stays on the stub.
 * link: the link to the moved task, made by the caller (Obsidian's link settings).
 */
function stubLine(taskLine, link, prefix) {
  const t = parseTaskLine(taskLine);
  const { blockId } = splitBody(t.body);
  const keep = blockId && !isOwnId(blockId) ? ` ^${blockId}` : '';
  return `${t.quote}${t.indent}${t.marker} ${prefix ? prefix + ' ' : ''}${link}${keep}`;
}
