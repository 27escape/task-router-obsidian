# TaskRouter sample vault

Fictional notes for trying TaskRouter. Build first (`node tools/build.mjs` copies the plugin here), then open this folder as a vault and switch the plugin on. Preview mode is **off** here, so tasks really move; `git restore -- "sample vault"` puts everything back.

## Routes
- [[Acme Widgets]] claims `acme` and `acme-infra`; its Tasks section has intro text and a query above its list.
- [[Globex]] claims `globex` but so does [[Northwind Traders]]: a **clash** (Notice, problems panel). Northwind's own `northwind` still routes.
- [[Contoso]] claims `contoso`; it has **no Tasks heading**, so one is added at the end.
- [[Bad values]] has `taskrouter` values that can't be read.

## Things to try
1. Open [[2026-12-08]]. Its tasks were there before you opened it, so nothing moves on its own: run **Route tasks in this note now** (the task under the cursor stays). Check each case against the notes beside it.
2. In the same note, type a new task such as `- [ ] Ring Sam Taylor #task #contoso` and wait: it moves after the open-note quiet time (60 s), or straight away when you close the note.
3. Type `#acme` slowly and on to `#acme-infra`: nothing moves to Acme while you type.
4. **Undo last move**, **Show move log**, **Show problems**.
5. **Tasks that follow a note:** in [[2026-12-08]], run **Bring tasks in this note up to date with their linked notes**: the task with `-> [[Globex renewal]]` becomes `[/]` (Globex renewal is `inprogress`); the one that only mentions it doesn't. Then change [[Globex renewal]]'s `status` to `done` and watch the task tick. Beside each `->` link a small figure shows progress: **40%** from Globex renewal's `progress` property, **2/4** counted from [[Contoso pricing]]'s checkboxes (the cancelled one doesn't count). The line below them isn't a task, but its two `->` links get figures too. Tick a checkbox in Contoso pricing and the figures change; the daily note itself never does.
6. Create today's daily note from [[Templates/Daily]]: the template's own task never moves (Templates is excluded), but the copy in the daily note can.
