# Next steps (working notes for Claude and Kevin)

Kept in the repository so a session on any computer can pick up. Newest first. Examples use the sample vault's
fictional names only.

## Next release

- **Excluded folders: commas as well as new lines** (Kevin, 15 Dec). A setting typed as `2.Resources/templates, 4.Archive`
  is read today as one folder that doesn't exist, so neither folder is excluded. Split on commas and new lines
  (`src/plugin/settings.js`, and when the setting is loaded, so an existing value like that starts working), and say
  so in the setting's description ("One folder per line, or separated by commas."). Keep the settings key `excluded`
  (a list). A test for the comma case.
  - Alternative, Kevin's idea: add folders one at a time from a box with folder search (suggestions as you type, as
    Neon Work's path suggestions in `src/shared/shared-ui.js`), each shown with a remove button. Harder to mistype;
    more code. Decide which before building.

## Done

- **0.2.0 released** (15 Dec): tasks that follow their linked note's status (`-> [[note]]`, spec 16); What's new as a
  notice after an update, click to open (spec 17); development builds as `<next>-beta.<N>`.
