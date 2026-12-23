# TaskRouter

There are other task routers for Obsidian, but this one fits my need: when I write meeting notes I create tasks, but those tasks really belong in a specific note.
I create a target note with a `taskrouter` property, whose value (or list of values) is the tag I use on tasks in my meeting notes.
Each task is then moved to the note that needs it. The meeting note keeps a link to where the task went, and the task gets a link back to where it was written, so nothing is lost.

> [!NOTE]
> **0.2.3:** progress beside every `-> [[link]]`: the linked note's `progress` property, or its checkboxes counted. Shown, never written into your note. See [the release notes](docs/release-notes/0.2.3.md).
> **0.2.2:** the task tag (`#task`) never routes, whichever task rules are used. See [the release notes](docs/release-notes/0.2.2.md).
> Earlier releases: see [all the releases on GitHub](https://github.com/27escape/task-router-obsidian/releases).

```markdown
In 2026-W50, you type:
- [ ] Chase the licence renewal #task #acme 📅 2026-12-12

A little later, 2026-W50 has:
- ↪ [[Acme Widgets#^tr-k3f9q2|Chase the licence renewal]]

and Acme Widgets (which has the property taskrouter: acme) has, under ## Tasks:
- [ ] Chase the licence renewal #task #acme (from [[2026-W50]]) ➕ 2026-12-08 📅 2026-12-12 ^tr-k3f9q2
```

Works on desktop and mobile, and with the [Tasks](https://github.com/obsidian-tasks-group/obsidian-tasks) plugin (it isn't needed). Everything runs locally.

## Getting started

1. Give the note that should collect tasks a `taskrouter` property naming its tag: `taskrouter: acme`, or several: `taskrouter: [acme, acme-infra]`. With or without `#`; upper and lower case are the same.
2. Tag a task with that tag anywhere else: `- [ ] Order parts #task #acme`.
3. **TaskRouter starts in preview mode.** Nothing moves yet: *Show move log* lists what would have moved. When you're happy, switch **Preview mode** off in the settings.

## How it decides

- **A real task:** a checkbox line (any status: to do, done, cancelled, custom) carrying the task tag — the Tasks plugin's global filter, or TaskRouter's own setting. No task tag means every checkbox counts.
- **One route tag:** exactly one tag on the task line that some note claims. `#acme` matches `acme`; `acme` as plain text, `#acme-old`, `#acmeX` and `#acme/infra` don't. A task with two route tags doesn't move (it's listed in the problems panel).
- **Never the task tag:** a note can't claim the task tag (`#task`), or a tag under it such as `#task/work`, as a route: every task carries it. A note that tries is listed in the problems panel; its other tags still route.
- **One note per tag:** if two notes claim the same tag, that tag stops routing until only one does; you get a Notice, and the problems panel lists both notes. Other tags carry on.
- **Not read:** the properties block, code blocks, inline code, comments, and excluded folders (your templates folder is excluded on install). Tasks in callouts are routed.

## When it moves

- After the note has been quiet for the **quiet time** (15 s), or straight away when you close it.
- The note open in an editor waits the longer **open-note quiet time** (60 s), and a task never moves while the cursor or a selection is on it.
- A task line must read the same at two checks in a row, so half-typed tags don't move.
- Nothing moves during the **start-up pause** (30 s), and the vault is never swept on its own: *Route tasks in the whole vault* does that, after showing you the list.

## What a move does

- **The stub** keeps the list marker and indentation, and becomes a link to the moved task: no checkbox, tags or dates. The prefix (`↪`) is a setting.
- **The task** keeps all its tags and dates, gets a created date if it has none (Tasks emoji `➕` or Dataview `[created:: ]`), a link back to where it came from (a setting), and a block id. Indented child lines move with it.
- **Where it goes:** the first item of the list under `## Tasks` in the target note; the heading is added at the end of the note when missing. The heading text is a setting.
- **Never lost:** the task gets its block id first, then goes into the target, and only then becomes a stub, so an interruption leaves at worst a brief duplicate. *Undo last move* puts it back if neither note has been edited since.

## Tasks that follow a note

Often a task's work lives in another note: a project or a research note. Put `->` before the link, and the task's checkbox follows that note's `status` property (switch it on in the settings: **Follow linked notes' status**).

```markdown
- [ ] Agree renewal terms #task -> [[Globex renewal]] see also [[Contoso pricing]]
```

- Only the first link after `->` counts; other links are ordinary.
- When the note's status changes, every task following it changes too: `inprogress` → `[/]`, `paused` or `waiting` → `[~]`, `done` → `[x]`, `cancelled` → `[-]`, `init`, `created` or `draft` → `[ ]`. The map is a setting; a status not in it leaves the task alone.
- A task you type with `[ ]` takes the note's current status. A task you tick by hand stays as you set it until the status next changes.
- A note without a status (an ordinary note) never changes the task.
- *Bring tasks in this note up to date with their linked notes* catches up a whole note.
- **Progress beside the link:** after every `-> [[link]]`, on any line (a task, a list item, a heading or plain text), a small figure shows how far the linked note has got: its `progress` property (`60`, `60%` or `3/5`), or else its checkboxes counted (`4/7`, cancelled ones left out). It's shown, never written into your note, so it's always current. The property name is a setting, in case your notes already use `progress` for something else.

## Devices

Every device routes the tasks typed on it. Tasks that arrive by sync are left for the device they were typed on, so two devices never move the same task. One device can be the **primary router** (Settings → Devices): it also routes tasks that arrive from elsewhere — sync, templates, other plugins, scripts.

## Commands

| Command | Does |
|---|---|
| Route tasks in this note now | Moves the note's tasks without waiting (not the one under the cursor). |
| Route tasks in the whole vault | Lists every task that would move, then moves them when you confirm. |
| Show problems | Clashing tags, tasks with two route tags, notes claiming the task tag, unreadable `taskrouter` values, failed moves. |
| Show move log | The last 500 moves (and previews). |
| Undo last move | Puts the last moved task back, if neither note has been edited since. |
| Make this device the primary router | See *Devices*. |
| Show release notes | What's new: the notes of the last few releases. After an update, a notice offers them (click it). |
| Bring tasks in this note up to date with their linked notes | Sets each task with `->` from its linked note's status, hand-set ones too. |

## For developers

Plain JavaScript, no dependencies, no bundler. See [AGENTS.md](AGENTS.md), [docs/spec.md](docs/spec.md) and [docs/architecture.md](docs/architecture.md).

```bash
node tools/build.mjs                 # dist/task-router/{main.js,styles.css,manifest.json} as <next>-beta.<N>, also copied into the sample vault
node tools/build.mjs --release       # the manifest's version (tools/release.sh does this)
node --test test/*.test.mjs          # unit and end-to-end tests
node tools/check.mjs dist            # local-only rules, timers, writes, file sizes, manifest
tools/release.sh patch               # release (see tools/release.sh --help)
```

Licence: MIT.
