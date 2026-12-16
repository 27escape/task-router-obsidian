// Development builds: between releases the plugin is built as <next>-beta.<N>, so each new build shows What's new
// after you reload it. <next> is the newest drafted release note newer than the last release tag (else that tag's
// next patch); N is the number of commits since that tag. tools/release.sh and the release workflow build with
// --release, which keeps the manifest's X.Y.Z. Only the built files carry a beta; the repository's manifest never does.
// A build of the release commit itself (no commits since the tag, no uncommitted changes in src/) is that release:
// numbering it as the next version's beta.0 made the same code look newer than the release.
// Used by tools/build.mjs; tested in test/release-notes.test.mjs. (The same as Neon Work's.)
import { execFileSync } from 'node:child_process'; // build tool only, never in the plugin
import { cmpVersion } from './release-notes.mjs';

/** { lastTag, notes: ['X.Y.Z', …], commits, manifest, dirty } → 'X.Y.Z-beta.N', or the release itself (see above). */
export function betaVersion({ lastTag, notes, commits, manifest, dirty = false }) {
  if (lastTag && !commits && !dirty && lastTag === manifest) return lastTag;
  let next = '';
  if (lastTag) {
    const drafts = notes.filter((v) => cmpVersion(v, lastTag) > 0).sort((a, b) => cmpVersion(b, a));
    if (drafts.length) next = drafts[0];
    else {
      const p = lastTag.split('.').map((x) => parseInt(x, 10) || 0);
      next = `${p[0]}.${p[1]}.${(p[2] || 0) + 1}`;
    }
  } else next = manifest;
  return `${next}-beta.${commits}`;
}

/** The last release tag (X.Y.Z, highest) and the commits since it, from git; nothing when git can't tell. */
export function gitInfo() {
  const git = (...args) => execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  try {
    const lastTag = git('tag', '--list').split('\n').filter((t) => /^\d+\.\d+\.\d+$/.test(t)).sort((a, b) => cmpVersion(b, a))[0] || '';
    const commits = parseInt(lastTag ? git('rev-list', '--count', `${lastTag}..HEAD`) : git('rev-list', '--count', 'HEAD'), 10) || 0;
    const dirty = git('status', '--porcelain', '--', 'src') !== '';
    return { lastTag, commits, dirty };
  } catch {
    return { lastTag: '', commits: 0, dirty: true };
  }
}
