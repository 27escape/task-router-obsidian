# Next steps (working notes for Claude and Kevin)

Kept in the repository so a session on any computer can pick up. Newest first. Examples use the sample vault's
fictional names only.

## Next

- **The task tag as a route** (16 Dec, raised with Kevin, not yet agreed): with TaskRouter's own rules the task tag is
  never a route tag, but with the Tasks plugin's rules (`fromTasks`, `src/core/plan.js`) it can be, so
  `taskrouter: task` would route every task. Proposed: never treat the task tag as a route, whichever rules are used.

## Now

- **Settings page reworked** (16 Dec, not released, in 0.2.1): Kevin found adding a folder redrew the whole page and
  jumped to the top. Reviewed against Obsidian's guidelines and its own Excluded files setting; now built once and
  changed in place, lists in windows (Excluded folders → Manage, `folders.js`; Status to checkbox → Edit,
  `status-map.js`), new order, one-line descriptions. `test/settings.test.mjs` builds the page and windows against a
  pretend UI. Later: Obsidian 1.13's declarative settings (searchable, built-in lists) once every device is on 1.13.

- **Excluded folders one at a time** (15 Dec, not released, draft notes 0.2.1): `src/plugin/folders.js`. A box with
  folder suggestions (AbstractInputSuggest), Add / Enter for a typed folder (must exist), each folder listed with a
  remove button, "Not in this vault" on one that has gone. Kevin chose this over commas-or-new-lines. Saved entries
  holding several folders ("a, b", several lines) are split on load unless the entry is itself a folder, so his E2I
  value `2.Resources/templates, 4.Archive` becomes two folders. Kevin to try the settings page (the test stand-in has
  no settings UI).

## Done

- **0.2.0 released** (15 Dec): tasks that follow their linked note's status (`-> [[note]]`, spec 16); What's new as a
  notice after an update, click to open (spec 17); development builds as `<next>-beta.<N>`.
