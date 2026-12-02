#!/usr/bin/env bash
set -euo pipefail

# GitHub can rerun a single failed job after a newer release has gone live.
current=$(gh api "repos/$GITHUB_REPOSITORY/git/ref/heads/main" --jq .object.sha)
if [[ "$current" != "$GITHUB_SHA" ]]; then
  echo "::error::This revision was superseded. Deploy the current main revision."
  exit 1
fi
