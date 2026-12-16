# TaskRouter — notes for AI agents (Claude and others)

Obsidian plugin that moves tagged tasks into the note whose `taskrouter` property claims the tag, leaving a linked stub behind. Plain JavaScript, no runtime dependencies, no bundler: `tools/build.mjs` joins `src/` files in the order listed in `tools/files.json`. Work on the `claudeai` branch.

## Read first
- `docs/spec.md`: what the plugin does, decision by decision (agreed with Kevin; change it only with him).
- `docs/architecture.md`: how the code is laid out and why.
- `MAP.md`: every source file with its functions, classes and methods (regenerate: `node tools/map.mjs`).

## Where things are
- `src/core/`: the routing logic as plain functions, no Obsidian: `lines.js` (ignored lines, task lines, children), `tags.js` (tags, task tag, routes and clashes), `task.js` (metadata, stub, moved lines, block ids), `plan.js` (which tasks in a note move), `edit.js` (the text changes of the three move steps, target insertion, undo).
- `src/plugin/`: `plugin.js` (the Plugin class: settings, start-up, routes, commands); other files add methods with `Object.assign(TaskRouterPlugin.prototype, { ... })`: `watch.js` (when to move: dirty notes, quiet times, baseline, cursor), `move.js` (moving, the vault command, undo), `problems.js` (panel, status bar); plus `write.js` (safe writes, from Neon Work), `rules.js` (task rules, the Tasks plugin's settings), `device.js` (device id, primary router), `log.js` (move log), `modals.js`, `settings.js`.

## Build and test
- `node tools/build.mjs` → `dist/task-router/` (and the repo-root `manifest.json`, and a copy in the sample vault). Between releases the build is a development build, `<next>-beta.<N>` (`tools/version.mjs`: `<next>` is the newest drafted `docs/release-notes/X.Y.Z.md` past the last tag, N the commits since it), so each new build announces What's new (a build of the release commit itself, with nothing uncommitted in `src/`, is that release); `--release` (used by `tools/release.sh` and the release workflow) keeps the manifest's version. The repository's manifest never carries a beta.
- What's new: the last five `docs/release-notes/X.Y.Z.md` are built into `main.js` (`tools/release-notes.mjs`); draft the next release's notes as you go, so development builds show them.
- `node --test test/*.test.mjs`: `core.test.mjs` (the logic, against spec section 14) and `plugin.test.mjs` (the built plugin end to end against `test/fake-obsidian.mjs`; build first).
- `node tools/check.mjs dist`: local-only rules, timers, writes, file sizes, manifest.
- `tools/release.sh patch | minor | major | X.Y.Z [--dry-run]`: checks, version bump, build, main fast-forwarded, tag, push; GitHub Actions drafts the release, the script publishes it (needs `docs/release-notes/X.Y.Z.md`; `--help`). A release adds a line at the top of the README's `[!NOTE]` block, which holds only the current and previous release.
- `tools/setup-repo.sh`: one-off, creates the GitHub repo and pushes.
- Kevin tests in the sample vault, which moves tasks between its notes, may add notes and changes its `.obsidian` settings. **Always put it back before a release:** `git restore -- "sample vault" && git clean -fd -- "sample vault"`, and delete `move-log.json` in its plugin folder and `.obsidian/workspace*.json`. `tools/release.sh` does this as its first step (it lists what it will put back and asks). Commit any sample-vault change meant to be kept first. Close the sample vault in Obsidian before putting it back (Obsidian can write its open notes back over the restore).
- **Never commit testing changes to the sample vault:** stage files by name, not `git add -A`, and check `git status -- "sample vault"` is empty before every commit unless the change is meant. `test/sample.test.mjs` fails when the daily note has lost its tasks.
- Shell scripts need git's executable mark (the repo lives on a Windows drive, which doesn't keep it): `git update-index --chmod=+x tools/<new>.sh`.

## Rules
- **Never lose a task.** Keep the write order (block id, target, stub) and keep every step safe to run again.
- **Never rewrite the note the user is typing in:** text changes go through `writeNote` (the editor's minimal edit when the note is open).
- 100% local: no network, no system notifications, no `child_process`, no `eval`, no `innerHTML` with data.
- Keep settings keys, command ids, the view type and the log format; migrate saved settings on load when a default changes.
- Examples, tests and the sample vault use fictional names only (Contoso, Globex, Acme Widgets, Northwind Traders; Sam Taylor, Priya Shah, Alex Morgan, Jordan Lee).
- Files: one job each, target under 400 lines (500 at most). New file = entry in `tools/files.json` + `node tools/map.mjs`.
- Every bug fixed gets a test. Commits have no Claude attribution lines; the author is Kevin Mulholland <kevin@27escape.com>.
