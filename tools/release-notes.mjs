// The release notes in the plugin: the last few docs/release-notes/X.Y.Z.md, cut at build time and shipped inside
// main.js as TR_NOTES, so What's new works offline and matches the installed version. Pictures and relative links
// become links to GitHub at that release's tag (the plugin never loads anything from the network itself).
// Used by tools/build.mjs; tested in test/release-notes.test.mjs. (As Neon Work's.)

/** The repository; links point at its files at each release's tag. */
export const REPO = 'https://github.com/27escape/task-router-obsidian';

/** How many releases the plugin carries. */
export const NOTES_COUNT = 5;

/** Compare two versions part by part as numbers: 1.10.0 is newer than 1.9.0. Negative, 0 or positive. The plugin's
 * copy is notesCmp in src/plugin/notes.js: change both together. */
export function cmpVersion(a, b) {
  // X.Y.Z or X.Y.Z-beta.N (a development build): a beta is older than its release, beta.8 newer than beta.7
  const parse = (v) => {
    const [main, pre] = String(v || '').split('-');
    return { p: main.split('.').map((x) => parseInt(x, 10) || 0), beta: pre === undefined ? null : parseInt(pre.replace(/^\D*/, ''), 10) || 0 };
  };
  const x = parse(a);
  const y = parse(b);
  for (let i = 0; i < Math.max(x.p.length, y.p.length); i++) if ((x.p[i] || 0) !== (y.p[i] || 0)) return (x.p[i] || 0) - (y.p[i] || 0);
  if (x.beta === null || y.beta === null) return (x.beta === null ? 1 : 0) - (y.beta === null ? 1 : 0);
  return x.beta - y.beta;
}

/** Links that work from inside Obsidian: pictures and relative paths become links to the files on GitHub. */
export function notesLinks(text, base) {
  return text
    .replace(/!\[([^\]]*)\]\((?!https?:)([^)\s]+)\)/g, (m, alt, path) => `[🖼 Picture: ${alt || path} ↗](${base}/${path})`)
    .replace(/(?<!!)\[([^\]]+)\]\((#[^)\s]+)\)/g, (m, label, hash) => `[${label}](${base}/README.md${hash})`)
    .replace(/(?<!!)\[([^\]]+)\]\((?!https?:|mailto:|#)([^)\s]+)\)/g, (m, label, path) => `[${label}](${base}/${path})`);
}

/**
 * files: { 'X.Y.Z.md': text }. Returns [{ version, md, url }], newest first, at most `count`; files not named
 * X.Y.Z.md are left out; each note loses its "# …" title line. Links inside a note are relative to docs/release-notes/.
 */
export function releaseNotes(files, repo = REPO, count = NOTES_COUNT) {
  return Object.keys(files)
    .filter((f) => /^\d+\.\d+\.\d+\.md$/.test(f))
    .map((f) => f.slice(0, -3))
    .sort((a, b) => cmpVersion(b, a))
    .slice(0, count)
    .map((version) => {
      const md = String(files[`${version}.md`]).replace(/\r/g, '').replace(/^\s*# [^\n]*\n/, '').trim();
      const base = `${repo}/blob/${version}`;
      return { version, md: notesLinks(md, `${base}/docs/release-notes`), url: `${base}/docs/release-notes/${version}.md` };
    });
}
