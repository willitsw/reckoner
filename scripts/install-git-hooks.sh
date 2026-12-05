#!/bin/sh
set -eu

git_dir=$(git rev-parse --git-dir 2>/dev/null || true)
if [ -z "$git_dir" ]; then
  exit 0
fi

# Prefer repo-local hooks via core.hooksPath so edits to .githooks/ apply
# without a re-copy. Skip when already set (e.g. cloud VMs / custom harness).
current=$(git config --get core.hooksPath 2>/dev/null || true)
if [ -z "$current" ]; then
  git config core.hooksPath .githooks
  chmod +x .githooks/pre-commit 2>/dev/null || true
  exit 0
fi

# Legacy path: copy into .git/hooks when hooksPath is already set elsewhere.
mkdir -p "$git_dir/hooks"
cp .githooks/pre-commit "$git_dir/hooks/pre-commit"
chmod +x "$git_dir/hooks/pre-commit"
