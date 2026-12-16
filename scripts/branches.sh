#!/usr/bin/env bash
# The runs' branches whose work has landed (CLAUDE.md, Who decides): a gate/
# branch once develop has its commit (#1119), and a wip/<issue> branch once
# its issue is closed as completed and no open pull request uses it. Nothing
# else is touched.
#
# Run by .github/workflows/branches.yml each time CI passes on develop.
# Locally:
#   GH_REPO=boostctrl/ctrlcenter DRY_RUN=1 scripts/branches.sh
# DRY_RUN=1 says what it would do and does nothing.
set -euo pipefail
: "${GH_REPO:?set GH_REPO to owner/repo}"
OWNER=${GH_REPO%%/*}

gone() {
  if [ "${DRY_RUN:-}" = 1 ]; then echo "Would delete $1: $2"; return; fi
  if gh api -X DELETE "repos/$GH_REPO/git/refs/heads/$1" > /dev/null; then echo "Deleted $1: $2"
  else echo "Couldn't delete $1: $2"; fi
}

# Asked for without the trailing slash, which a cloud session's proxy refuses,
# and so filtered by name: heads/gate also matches a branch named gatekeeper.
gh api "repos/$GH_REPO/git/matching-refs/heads/gate" \
  --jq '.[] | select(.ref | startswith("refs/heads/gate/")) | "\(.ref | ltrimstr("refs/heads/")) \(.object.sha)"' |
while read -r branch sha; do
  # develop has the commit when it's the same or ahead of it.
  status=$(gh api "repos/$GH_REPO/compare/$sha...develop" --jq .status 2> /dev/null) || status="not found"
  case "$status" in
    ahead | identical) gone "$branch" "develop has ${sha:0:7}" ;;
    *) echo "Kept $branch: develop doesn't have ${sha:0:7} ($status)" ;;
  esac
done

gh api "repos/$GH_REPO/git/matching-refs/heads/wip" \
  --jq '.[].ref | select(startswith("refs/heads/wip/")) | ltrimstr("refs/heads/")' |
while read -r branch; do
  issue=${branch#wip/}
  case "$issue" in
    '' | *[!0-9]*) echo "Kept $branch: not named for an issue"; continue ;;
  esac
  state=$(gh api "repos/$GH_REPO/issues/$issue" \
    --jq 'if .state == "open" then "open" else "\(.state) \(.state_reason)" end' 2> /dev/null) || state="not found"
  open=$(gh api "repos/$GH_REPO/pulls?head=$OWNER:$branch&state=open" --jq length 2> /dev/null) || open="?"
  if [ "$state" = "closed completed" ] && [ "$open" = 0 ]; then
    gone "$branch" "#$issue is closed as completed"
  else
    echo "Kept $branch: #$issue is $state, with $open open pull request(s)"
  fi
done
