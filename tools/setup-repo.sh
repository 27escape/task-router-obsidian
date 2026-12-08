#!/usr/bin/env bash
# One-off: put this plugin on GitHub. ./tools/setup-repo.sh   (adapted from neon-work-theme's)
#   1. checks git and the GitHub CLI (gh, signed in: gh auth login)
#   2. creates the public repo 27escape/task-router-obsidian with its description and topics (skipped if it exists)
#   3. adds it as origin and pushes main (and the claudeai branch, when there is one)
# Then: write docs/release-notes/0.1.0.md, ./tools/release.sh 0.1.0, and submit the plugin to the community list
# (a pull request to obsidianmd/obsidian-releases adding it to community-plugins.json).
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
fail() { printf '\nStopped: %s\n' "$*" >&2; exit 1; }
REPO="${1:-27escape/task-router-obsidian}"
DESC="Obsidian plugin: tag a task with where it belongs and TaskRouter moves it into that note, newest first under a Tasks heading, leaving a link behind. Works with the Tasks plugin, on desktop and mobile."
TOPICS="obsidian,obsidian-plugin,obsidian-md,tasks,task-management"

command -v gh >/dev/null || fail "the GitHub CLI isn't installed: https://cli.github.com (on WSL: sudo apt install gh)"
gh auth status >/dev/null 2>&1 || fail "the GitHub CLI isn't signed in: gh auth login"
[ -z "$(git status --porcelain)" ] || { git status --short; fail "the working tree has changes: commit them first"; }
git rev-parse -q --verify refs/heads/main >/dev/null || fail "there is no main branch yet"

echo "== GitHub repo $REPO"
if gh repo view "$REPO" >/dev/null 2>&1; then
  echo "   already there"
else
  gh repo create "$REPO" --public --description "$DESC" --disable-wiki
  echo "   created"
fi
gh repo edit "$REPO" --description "$DESC" --add-topic "$TOPICS" >/dev/null

echo "== origin"
URL="https://github.com/$REPO.git"
if git remote get-url origin >/dev/null 2>&1; then
  # https or ssh: either is fine, as long as it is this repo
  CUR="$(git remote get-url origin)"
  case "$CUR" in
    "https://github.com/$REPO" | "https://github.com/$REPO.git" | "git@github.com:$REPO" | "git@github.com:$REPO.git") echo "   already set: $CUR" ;;
    *) fail "origin is $CUR, not $REPO" ;;
  esac
else
  git remote add origin "$URL"
  echo "   $URL"
fi

echo "== push"
# a repo made on github.com can start with its own commit (a LICENSE or README): merge it in, keeping our files
git fetch -q origin
if git rev-parse -q --verify origin/main >/dev/null && ! git merge-base --is-ancestor origin/main main; then
  echo "   GitHub has commits we don't: merging them into main, keeping our versions of any file in both"
  BRANCH="$(git rev-parse --abbrev-ref HEAD)"
  git checkout -q main
  git merge -q --allow-unrelated-histories -X ours origin/main -m "Merge GitHub's initial commit (our files are kept)"
  git checkout -q "$BRANCH"
fi
git push -u origin main
if git rev-parse -q --verify refs/heads/claudeai >/dev/null; then git push -u origin claudeai; fi
echo "== Done: https://github.com/$REPO"
echo "   Next: docs/release-notes/0.1.0.md, ./tools/release.sh 0.1.0, then submit to the community plugin list"
