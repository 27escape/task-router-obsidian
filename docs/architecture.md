# TaskRouter — architecture

The behaviour is in [spec.md](spec.md); this note is about how the code is arranged.

## One file, built from parts

`tools/build.mjs` joins the files listed in `tools/files.json` into one `main.js`: the header (which takes what it needs from `obsidian`), then `src/core`, then `src/plugin`, then `module.exports = TaskRouterPlugin`. Top-level names are shared, so helpers are plain functions; plugin methods live in several files through `Object.assign(TaskRouterPlugin.prototype, { … })`. A `/* @src path */` line before each part leads from `main.js` back to its file.

## Pure core, thin plugin

```mermaid
flowchart LR
  subgraph core["src/core (no Obsidian)"]
    lines[lines.js] --> plan[plan.js]
    tags[tags.js] --> plan
    task[task.js] --> plan
    task --> edit[edit.js]
  end
  subgraph plugin["src/plugin"]
    watch[watch.js<br/>when] --> move[move.js<br/>how]
    move --> write[write.js]
    plugin_[plugin.js<br/>routes, commands] --> watch
  end
  plan --> watch
  plan --> move
  edit --> move
```

- **`src/core`** turns text into decisions and text into new text: which lines can't be read, which tasks move where (`planNote`), and the exact change each move step makes (`addBlockId`, `insertTask`, `replaceWithStub`). Each step returns the text unchanged when there is nothing to do, which is what makes an interrupted move safe to finish. `test/core.test.mjs` runs these directly.
- **`src/core/follow.js`** reads `-> [[note]]` on a task line and the status map, and changes checkboxes (`followUpdate`). `src/plugin/follow.js` watches status changes (Obsidian's `changed` event, and at start-up against the statuses this device last saw) and finds the tasks through Obsidian's link index (`resolvedLinks`).
- **`src/plugin`** decides *when* (watch.js) and does the writing (move.js), always re-planning just before a move so it uses the note and routes as they are at that moment. `test/plugin.test.mjs` runs the built plugin against `test/fake-obsidian.mjs`.

## When a task moves

1. Typing in an editor (`editor-change`) marks the note dirty. When a note is opened, the task lines already in it are remembered as its *baseline*: they weren't typed here.
2. A change from elsewhere (`modify` with no recent typing and no recent write by TaskRouter) adds its task lines to the baseline; on the primary device it also marks the note dirty, and then every task in it may move.
3. Every 5 seconds, each dirty note whose quiet time has passed (or that was just closed) is planned. A task moves when it was typed here (not in the baseline) or the primary rule applies, the cursor isn't on it, and it was found at the previous check too.

## Writing

`writeNote` (from Neon Work) queues one write per note and, when the note is open in an editor, applies the change as a minimal editor edit so the cursor and undo history survive; otherwise it uses `vault.process`. Writes are marked so their own change events aren't taken for typing or sync.

## State

- Settings (`data.json`, synced with the vault): see `TR_DEFAULTS` in `plugin.js`.
- Per device (Obsidian's local storage, not synced): the device id and name.
- Move log (`move-log.json` in the plugin folder): the last 500 moves and the tasks undo put back.
- Built into `main.js`: `TR_VERSION` (the manifest's, or `<next>-beta.<N>` for a development build) and `TR_NOTES` (the last five release notes), by `tools/build.mjs`.
- Settings also hold `notesSeen`, the last version whose notes were opened: What's new opens by itself while the installed version is newer.
- Per device: the statuses it last saw (`task-router-statuses`), so the primary device can follow what changed while it wasn't running.
- In memory only: routes, dirty notes, baselines, problems.
