# TaskRouter — specification

Obsidian plugin `task-router` (repo `27escape/task-router-obsidian`), MIT licence, desktop and mobile.

Status: agreed 2026-12-08. This is what the first release does; anything marked *later* is not in it.

## 1. Purpose

You jot tasks wherever you happen to be writing (a daily note, meeting notes, a weekly note) and tag each one with where it belongs. TaskRouter moves the task into the note that collects tasks for that tag, newest first under a `## Tasks` heading, and leaves a link behind where you wrote it.

```markdown
In 2026-W50.md, you type:
- [ ] Chase the licence renewal #task #acme 📅 2026-12-12

A little later, 2026-W50.md has:
- ↪ [[Acme Widgets#^tr-k3f9q2|Chase the licence renewal]]

and Acme Widgets.md (which has `taskrouter: acme`) has, under ## Tasks:
- [ ] Chase the licence renewal #task #acme (from [[2026-W50]]) ➕ 2026-12-08 📅 2026-12-12 ^tr-k3f9q2
```

## 2. Terms

| Term | Meaning |
|---|---|
| **Route tag** | A tag on a task line that says where the task goes, e.g. `#acme`. |
| **Task tag** | The tag that marks a checkbox as a real task, e.g. `#task`: the Tasks plugin's global filter, or TaskRouter's own setting. May be empty. |
| **Target note** | A note whose `taskrouter` property claims one or more route tags. |
| **Source note** | The note the task was written in. |
| **Stub** | The line left in the source note, linking to the moved task. |
| **Primary device** | The one device that also routes changes it didn't type itself (sync, other plugins, scripts). |

## 3. Routes: the `taskrouter` property

- A target note claims route tags with its `taskrouter` property, as one value or a list:
  `taskrouter: acme` or `taskrouter: [acme, acme-infra]`.
- Values may be written with or without `#`; `acme` and `#acme` are the same.
- Matching **ignores case**, as Obsidian does for tags. Messages show the value as written.
- **Exact match only.** `#acme/infra` routes only if some note claims `acme/infra`; it never falls back to `acme`.
- **A tag routes only if a note claims it.** Any other tag is ordinary and is never flagged.
- **The task tag never routes** (0.2.2), nor any tag nested under it (`#task/work`), whichever task rules are used: every task carries it, so claiming it would route every task. With the Tasks plugin's rules this applies when its global filter is a single tag; a plain-text filter (`TODO`) is not a tag. A note that claims the task tag is listed in the problems panel, and its other route tags still work.
- **Each tag may be claimed by one note only.** A tag claimed by two or more notes is a *clash* (section 9): that tag stops routing; other tags, including others in the same notes' lists, carry on.
- The list of routes is built from Obsidian's note index after the start-up pause and kept up to date from its change, rename and delete events. It never re-reads every note.

## 4. Which lines move

A line is routed when **all** of these hold:

1. It is a checkbox line: a list item (`-`, `*`, `+` or `1.`) followed by `[c]`, where `c` is **any** status character (`[ ]`, `[x]`, `[/]`, `[-]`, custom ones). Every task moves, whatever its status.
2. It carries the task tag, if a task tag is set. If the task tag in use is empty, every checkbox line counts. If the Tasks global filter is plain text rather than a tag, it is matched the way Tasks matches it.
3. It carries **exactly one** route tag that is claimed and not clashing. The route tag must be a real tag on the task line itself: `#acme` matches, but plain `acme`, `#acme-old` and `#acmeX` do not.
4. A task with **two or more** route tags does not move; it is listed in the problems panel as ambiguous.
5. Tags on indented child lines never count; only the task line decides.
6. It is not in an ignored place (section 10).
7. It is not already in its own target note: a `#acme` task inside the note claiming `acme` stays put (not a problem). A target note can still be a source for *other* route tags.

Tasks inside callouts and quotes (`> - [ ] …`) are routed too.

## 5. The move

### 5.1 Block IDs
- The moved task gets a block ID `^tr-xxxxxx` (six base-36 characters).
- The ID is **derived, not random**: a hash of the source note's path, the task line's text and, if identical lines occur more than once in that note, which occurrence it is. Two devices moving the same task therefore make the same ID (section 7).
- **If the task already has a block ID**, the moved task keeps it **and the stub keeps it too**, so existing links to `[[Source#^id]]` land on the stub, which points onwards.

### 5.2 The stub
The task line is replaced, in place, by a stub that keeps the list marker and indentation and drops:
- the checkbox
- the task tag, the route tag **and every other tag** (all tags go with the task)
- the Tasks metadata, in emoji or Dataview form (dates, priority, recurrence, etc.)
- a generated block ID (a pre-existing one stays, 5.1)

What is left is a link with the description as its text, after the stub prefix (setting, default `↪`):
`- ↪ [[Acme Widgets#^tr-k3f9q2|Chase the licence renewal]]`

The link is made with Obsidian's own link function, so it follows the vault's settings (wikilinks or Markdown links, shortest path). In a callout the stub keeps its `>` prefix.

### 5.3 Child lines
Indented lines under the task (sub-tasks, notes) move with it, keeping their indentation relative to the task. If the routed task is itself indented under another line, the stub stays at that indentation.

### 5.4 The task in the target note
- The task keeps all its tags, **including the route tag**, and its metadata.
- The list marker becomes `- `; callout `>` prefixes are removed from the task and its children.
- **Link back** (setting, on by default): ` (from [[Source]])` is inserted immediately before the Tasks metadata — never after it, because Tasks only reads metadata at the very end of the line.
- **Created date**, added only if the task has none (emoji `➕` or Dataview `created::`): the day of the move, written YYYY-MM-DD, at the start of the metadata. Format: `➕ 2026-12-08` (Tasks emoji) or `[created:: 2026-12-08]` (Dataview), from the task rules (section 11).
- The block ID goes at the end of the line.

### 5.5 Where it goes in the target note
- The section is the first level-2 heading whose text matches the **Tasks heading** setting (default `Tasks`), ignoring case and trailing spaces.
- **Newest first:** if the section has a list, the task becomes the first item of that list (any intro text or ` ```tasks ` query block above the list stays where it is). If it has no list, the task goes at the end of the section, before the next heading.
- If the note has no such heading, `## Tasks` is added **at the end of the note** with the task under it.

## 6. When moves happen

| Rule | Default |
|---|---|
| A note that isn't open is eligible once it has been quiet for the **quiet time** — or as soon as it is closed. | 15 s |
| The note open in an editor is eligible after the longer **open-note quiet time**. | 60 s |
| Nothing at all happens until Obsidian has loaded, its note index is complete, and the **start-up pause** has passed. | 30 s |

Each time setting is a choice of 15, 30, 45 or 60 seconds.

Also:
- **Stable line:** a task moves only if its line reads the same on two checks in a row (catches half-typed tags such as `#acme` on the way to `#acme-infra`).
- **Cursor:** a task is never moved while the cursor or a selection is on the task or its child lines, in **any** open editor (split panes included).
- **Open notes are changed through the editor**, so the cursor and undo history survive. Closed notes are changed with Obsidian's safe file update (`vault.process`).
- The plugin never sweeps the whole vault on its own.
- **Commands:** *Route tasks in this note now* (ignores the timers, still honours the cursor rule) and *Route tasks in the whole vault* (shows a preview list first, then asks).

## 7. Devices and sync

- **Ordinary devices route only lines typed on that device**, seen through editor changes. Changes that arrive by sync are left for the device they were typed on.
- **The primary device also routes changes from other sources**: sync, templates, other plugins, scripts, Claude editing the vault.
- Each device makes a random **device ID** and keeps it, with a friendly **device name**, in Obsidian's per-device storage (`app.saveLocalStorage`), which does not sync.
- The synced settings hold the primary device's ID and name. The settings page shows "Primary router: Kevin's laptop" and a **Make this device primary** button; claiming primary on one device takes it from the others because only one ID is stored.
- Help text notes that if plugin settings are not synced between devices, each could claim primary, so set it on one only.
- **Safety net:** because block IDs are derived (5.1), a second device moving the same task makes the same ID, and the target check (8.1) skips the duplicate.

## 8. Never lose a task

### 8.1 Write order
1. **Source:** add the block ID to the task line, unless it has one.
2. **Target:** insert the task, unless a task with that ID is already there.
3. **Source:** replace the task and its child lines with the stub.

If the plugin stops anywhere (an error, mobile suspending the app), the next pass sees the ID and finishes. The worst case is a brief duplicate, never a lost task.

### 8.2 Check again just before moving
Just before writing, the route is worked out afresh: if the target was renamed or deleted, or the `taskrouter` property changed during the wait, the new route is used; if there is no route any more, the task stays put.

### 8.3 After the move
Once moved, the stub and the task belong to the user. TaskRouter never goes back to them: edits to the stub, the task, or deleting either, are left alone.

### 8.4 Move log and undo
- The last 500 moves are kept in the plugin's own folder (not in the notes), with source, target, ID, time, device and the original lines.
- *Show move log* opens it.
- *Undo last move* puts the original lines back and removes the task from the target, **only if neither has been edited since**; otherwise it refuses and says why.

### 8.5 Preview mode
- A setting that logs what *would* move and writes nothing.
- **A fresh install starts in preview mode**, so old tasks that already carry a route tag (including done ones) never move until you've seen the list and switched preview off.

## 9. Clashes and the problems panel

- **Notice when a clash appears**, once per clash: "#globex is claimed by Globex and Acme Widgets, so tasks tagged #globex won't move until only one note claims it." When it clears: "#globex now routes to Globex".
- **Problems panel** (a side-panel view, works on mobile) lists:
  - notes that claim the task tag (ignored as a route, section 3)
  - tags claimed by more than one note, each note as a link
  - tasks with two or more route tags, each linking to the line
  - `taskrouter` values that can't be read (a number, a nested list, an empty entry)
  - moves that failed (write error, vanished target), from the log
  - Tasks settings that can't be read (section 11)
- **Seeing there's a problem:** desktop — a status bar item ("TaskRouter: 2 problems") that opens the panel; mobile (no status bar) — the Notice, plus a ribbon icon and the *Show problems* command.

## 10. What TaskRouter reads

- **Markdown notes only** (no canvas or other files).
- **Excluded folders** (setting). On first run the templates folder is added automatically: Obsidian's core Templates folder and/or Templater's folder. The settings page shows a summary and a **Manage** button (as Obsidian's own Files and links → Excluded files); the window it opens adds folders one at a time from a box that suggests the vault's folders as you type (or type one and press Add or Enter: it must exist), lists each with a remove button, marks one no longer in the vault, and says on a line under the box what happened (added, already excluded, no such folder). No separators: settings saved before 0.2.1 that hold several folders in one entry ("a, b", or several lines) are split when loaded, unless the entry is itself a folder.
- **Never read:** fenced code blocks (including ` ```tasks ` queries), inline code, the properties block, and comments (`%% … %%`, HTML comments).

## 11. Settings

| Setting | Default | Notes |
|---|---|---|
| Task rules from | Tasks plugin if installed and on, else TaskRouter | *Tasks plugin* is offered only when Tasks is installed and on. A read-only line shows what Tasks currently has (global filter, date format). |
| Task tag (TaskRouter rules) | empty | Empty: every checkbox counts. |
| Created date format (TaskRouter rules) | Tasks emoji | Tasks emoji (`➕`) or Dataview (`[created:: ]`). |
| Tasks heading | `Tasks` | Level 2. |
| Stub prefix | `↪` | |
| Link back to source | on | |
| Quiet time | 15 s | 15 / 30 / 45 / 60 |
| Open-note quiet time | 60 s | 15 / 30 / 45 / 60 |
| Start-up pause | 30 s | 15 / 30 / 45 / 60 |
| Excluded folders | templates folder | Added one at a time, with folder suggestions. |
| This device's name | e.g. the OS host name | Per device, not synced. |
| Primary router | none | *Make this device primary* button. |
| Preview mode | **on** at install | |
| Follow linked notes' status | off | Section 16. |
| Status property | `status` | Section 16. |
| Status to checkbox | see 16.3 | Section 16. |
| Show progress beside the link | on | Section 16.7. |
| Progress property | `progress` | Section 16.7. |
| Count checkboxes | on | Section 16.7. |

**Reading the Tasks settings** goes through `app.plugins.plugins['obsidian-tasks-plugin']`, which is not an official interface. It is wrapped: if Tasks is switched off or uninstalled, or its settings can't be read, TaskRouter falls back to its own rules, shows a Notice and adds a problems-panel entry.

Saved settings are migrated on load when a default changes; settings keys and command ids, once released, are kept.

**The settings page** (0.2.1) follows Obsidian's plugin guidelines: general settings (Preview mode) first with no heading, then Task rules, Moved tasks, Where TaskRouter looks, Tasks that follow a note, Devices and Timing (rarely changed, last); sentence case; one short line of description each, the detail in the README. It is built once when opened and never redrawn: settings that depend on another (TaskRouter's own task rules, the follow-a-note settings) are shown and hidden in place, and lists are edited in windows opened from a summary row (Excluded folders → Manage; Status to checkbox → Edit, a row per status with a checkbox drop-down).

## 12. Commands

| Command | Does |
|---|---|
| Route tasks in this note now | Routes eligible tasks in the active note, ignoring the timers (cursor rule still applies). |
| Route tasks in the whole vault | Preview list, then routes on confirmation. |
| Show problems | Opens the problems panel. |
| Show move log | Opens the log. |
| Undo last move | As 8.4. |
| Make this device the primary router | As section 7. |
| Bring tasks in this note up to date with their linked notes | As 16.5. |
| Show release notes | As section 17. |

## 13. Repo and tooling

Same approach as Neon Work: plain JavaScript, no runtime dependencies, no bundler.

- `tools/build.mjs` joins `src/` files in the order listed in `tools/files.json` → `dist/task-router/{main.js,styles.css,manifest.json}`.
- `node --test test/*.test.mjs` with a small Obsidian stand-in (`test/load.mjs`). The parsing, matching, stub, ID and insertion logic are plain functions so they can be tested without Obsidian.
- `tools/check.mjs dist`: local only (no network, no `child_process`, no `eval`, no `innerHTML` with data, no system notifications), timers and event handlers cleaned up on unload, writes only through the safe paths, file sizes (target under 400 lines, soft cap 500).
- `tools/map.mjs` → `MAP.md`; `AGENTS.md` (the agent instructions; `CLAUDE.md` points to it); `docs/architecture.md`.
- `tools/release.sh` copied from Neon Work (`patch | minor | major | X.Y.Z | current | retry`, `--dry-run`, `--yes`, `--no-push`), needing `docs/release-notes/X.Y.Z.md`; `.github/workflows/release.yml` builds, tests, attests and drafts the GitHub release; the script publishes it.
- `tools/setup-repo.sh` adapted from the neon-work-theme one: checks git and `gh`, creates the public repo `27escape/task-router-obsidian` with description and topics (`obsidian, obsidian-plugin, obsidian-md, tasks, task-management`), sets `origin`, pushes `main`. Then `tools/release.sh 0.1.0` and submit to the community plugin list.
- **Code to reuse from Neon Work** (check, then copy what fits): per-device storage (`src/deck/device.js`), reading the Tasks plugin (`src/shared/task-done.js`), safe writes to an open note (`writeNote` / `minimalEdit` in `src/shared/shared-notes.js`).
- **Manifest:** id `task-router`, name `TaskRouter`, `isDesktopOnly: false`.
- **Sample vault** with fictional names only (Contoso, Globex, Acme Widgets, Northwind Traders; Sam Taylor, Priya Shah, Alex Morgan, Jordan Lee), one note per tricky case: a clash, a two-route-tag task, nested tasks, a task in a callout, a template, a target with no Tasks heading, a target with intro text and a tasks query above its list, existing block IDs, Tasks emoji and Dataview dates, an empty and a non-empty task tag.
- Commits authored by Kevin Mulholland <kevin@27escape.com>, no Claude attribution lines; work on the `claudeai` branch.

## 14. Acceptance checks

Each becomes a unit test or a sample-vault case.

1. Given `Acme Widgets` has `taskrouter: acme`, when `- [ ] Chase the licence renewal #task #acme` is typed in another note and left quiet for 15 s, then the line becomes a stub linking to the task under `## Tasks` in `Acme Widgets`, with a created date and link back.
2. `taskrouter: [acme, globex]` routes both tags; `taskrouter: "#Acme"` routes `#acme`.
3. Two notes claiming `globex`: `#globex` tasks don't move, a Notice appears once, the panel lists both notes; `#acme` still routes. Removing one claim restores routing with a Notice.
4. `#acme/infra` with only `acme` claimed: doesn't move.
5. A task with `#acme #globex`: doesn't move; listed as ambiguous.
6. `acme` as plain text, `#acme-old` and `` `#acme` `` in inline code: don't route.
7. With an empty task tag, `- [ ] Call Priya #acme` routes; with task tag `#task`, it doesn't.
8. Done (`[x]`), cancelled (`[-]`) and custom-status tasks route.
9. Child lines move with the task, indentation kept; a child's own route tag is ignored.
10. A task in a callout routes; the stub keeps `>`, the moved task loses it.
11. A task with an existing `^abc` keeps it in the target, and the stub keeps `^abc` too.
12. The stub carries no checkbox, tags or metadata; the moved task keeps every tag including the route tag.
13. The link back sits before the metadata, and Tasks still reads the task's dates.
14. An existing created date (emoji or Dataview) is kept, not duplicated.
15. Target with no `## Tasks`: the heading is added at the end. Target with a list: the task becomes the first item. Target with intro text and a query block: they stay above the task.
16. A task in the target note with its own route tag stays put.
17. The cursor on the task line in any open editor: no move until it leaves.
18. A half-typed tag that changes between checks: no move until stable.
19. A change arriving by sync on a non-primary device: not routed; on the primary device: routed.
20. Interrupting after step 2 of 8.1: the next pass stubs the source without adding a second copy. The same task moved by two devices: one copy in the target.
21. A template folder task: never routed.
22. Fresh install: preview mode on; the preview lists old tagged tasks; nothing is written until preview is switched off.
23. Undo last move restores both notes when unedited; refuses with a reason when either was edited.
24. Tasks plugin switched off while chosen as the source: falls back to TaskRouter rules, Notice and panel entry.
25. Nothing happens during the start-up pause.

## 15. Decided against

- Falling back from a nested tag to its parent route.
- Moving a task with two route tags to the first one.
- Flagging tags that no note claims (impossible to tell from ordinary tags).
- Keeping a stub and its task in step after the move. (A task following its linked note's status, section 16, is a different thing: it follows the note, not the stub.)
- Sweeping the vault automatically.

## 16. Tasks that follow a linked note

Added 2026-12-15. A task often has a note where its work lives: a project or a research note. The task line says so with an arrow before the link, and its checkbox then follows that note's status, so the task in a daily or weekly note shows how the work is going without anyone ticking it twice.

```markdown
In 2026-W50.md:
- [ ] Agree renewal terms #task -> [[Globex renewal]] see also [[Contoso pricing]]

When Globex renewal's status becomes inprogress, the task becomes:
- [/] Agree renewal terms #task -> [[Globex renewal]] see also [[Contoso pricing]]
```

### 16.1 The link
- `->` (or `→`) followed straight away by a link, spaces allowed: a wikilink (`[[Note]]`, `[[Note|alias]]`, `[[Note#Heading]]`) or a Markdown link (`[text](Note.md)`). Only the **first** link after the arrow counts; other links on the line are ordinary.
- The line must be a task by the task rules (section 4.1 and 4.2): a checkbox line carrying the task tag. Any checkbox line counts, indented sub-tasks included, wherever it is (a task moved by TaskRouter keeps following from its new note).
- Not read: the places in section 10 (code, comments, properties, excluded folders).
- The link is resolved as Obsidian resolves it from that note. A link to a note with no status, or to no note, does nothing: the checkbox is yours.

### 16.2 Status
- The linked note's **status property** (setting, default `status`). A list gives its first value. Compared trimmed and ignoring case.

### 16.3 Status to checkbox
A setting, kept as text, one line per checkbox, `statuses: [c]`; edited in a window with a row per status and a checkbox drop-down (section 11). The default:

```
init, created, draft: [ ]
inprogress: [/]
paused, waiting: [~]
done: [x]
cancelled: [-]
```

A status not in the map (e.g. `blocked`) leaves the task alone. Lines that can't be read (text edited by hand) are skipped.

### 16.4 When the checkbox changes
- **The note's status changes** to a value in the map: every task following it, in every note, gets the matching checkbox. A note that is reopened (done → inprogress) unticks its tasks.
- **Between changes, the task is yours.** A task ticked by hand stays as set until the note's status next changes. Nothing is flagged.
- **A task just typed** (not in the note when it was opened here, as section 6) with an empty checkbox `[ ]` takes the linked note's current status when its note is next checked (section 6 timing). A task typed with another checkbox is left as typed. The cursor rule applies.
- **Devices** (as section 7): a status changed on this device (typed in the note, or changed while the note is open here, e.g. in the Properties panel) is followed here. The primary device also follows status changes from elsewhere (sync, other plugins such as Neon Work, scripts), including those made while it wasn't running: each device keeps the statuses it last saw in its own storage (not synced) and compares at the end of the start-up pause. The first start-up on a device only remembers.
- **Writes** go through `writeNote` (section 6), changing only the checkbox character.
- **Off** by default (setting *Follow linked notes' status*). **Preview mode** writes nothing and the Notice says how many tasks would change.
- A Notice says how many tasks changed: "3 tasks following Globex renewal set to [/] (inprogress)."

### 16.5 Command
*Bring tasks in this note up to date with their linked notes*: every task in the active note that follows a note gets the checkbox its status maps to, hand-set ones included. For catching up after switching the feature on, or after ticking by hand.

### 16.7 Progress beside the link (0.2.3)
- Beside **every** `-> [[link]]` (or `→`), on any line — a task, a plain list item, a heading, a paragraph; several on one line each get one — a small figure shows the linked note's progress. (Only task lines follow a note's status, 16.4: they have a checkbox to set.) Inline code and comments don't count. **Shown, never written** into the note: drawn by the editor (live preview and source mode) and in reading view, so the note's text never changes, nothing syncs and nothing clashes with typing. Every open editor redraws it when a note changes.
- **From the note's progress property** (setting *Progress property*, default `progress`; a setting because a vault may already use the name): `60` or `60%` → **60%**, `3/5` → **3/5**; anything else is ignored.
- **Else from its checkboxes** (setting *Count checkboxes*, on): done (`[x]`, `[X]`) of all but cancelled (`[-]`), e.g. **4/7**; no checkboxes, no figure.
- Setting *Show progress beside the link*, on; it works whether or not the checkbox follows the status (16.4 *Off*).
- Checks: the property (number, percentage, fraction, nonsense ignored); counting with a cancelled one; another property name; switched off; a figure straight after each `->` link on a line, task or not, none for plain links or links in inline code.

### 16.6 Acceptance checks
1. `-> [[A]] see [[B]]`: follows A only; a link not straight after the arrow, a link in inline code, or a line that isn't a task: follows nothing.
2. A's status draft → inprogress: every task following A, in every note, becomes `[/]`; a task that only mentions `[[A]]` is unchanged.
3. Done → `[x]`; reopened → `[/]` again; paused → `[~]`; an unmapped status changes nothing.
4. A task ticked by hand stays as set when A is re-read with the same status.
5. Off, or preview mode: no change (preview: a Notice).
6. A status change arriving from elsewhere: not followed on an ordinary device, followed on the primary.
7. Primary device, status changed while closed: followed after the start-up pause; first start-up only remembers.
8. A task typed with `[ ]` and a link to an inprogress note becomes `[/]` once the cursor leaves it; one typed `[x]` stays `[x]`.
9. The command sets hand-set tasks too.
10. A routed task with a follow link moves as usual and keeps following from its target note.

## 17. What's new and development builds

Added 2026-12-15, as in Neon Work.

- **What's new:** the last five release notes (`docs/release-notes/X.Y.Z.md`) are built into the plugin, so they work offline and match the installed version; links in them point at GitHub at that release's tag. A window shows one release at a time, with a button per release (the installed one marked "yours") and a link to all the releases on GitHub.
- **After an update** — the installed version is newer than the last notes announced (setting `notesSeen`, synced) — a Notice says so once Obsidian has loaded ("TaskRouter updated to 0.2.0. Click to see what's new."), and clicking it opens the window. Once per update: the installed version is then remembered. Not a window by itself: TaskRouter works in the background, and windows from several plugins at start-up stack up in front of you. A fresh install has nothing new to show. *Show release notes* opens the window at any time.
- **Development builds:** between releases the build is `<next>-beta.<N>`: `<next>` is the newest drafted release note past the last release tag (else that tag's next patch), N the commits since the tag. A beta is older than its release and newer than the previous one, so each new development build shows What's new. Releases build with `--release`, which keeps the manifest's `X.Y.Z`; the repository's manifest never carries a beta.
