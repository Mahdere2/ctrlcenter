#!/bin/bash
# Claude Code SessionStart hook, for cloud sessions only: the scheduled runs
# and the maintainer's. It sets up what each run used to work out for itself,
# a few turns at a time:
# - Node 24.17 or later first on PATH (package.json's engines). The cloud
#   image puts Node 22 first, and nvm isn't there.
# - CHROMIUM_PATH, the preinstalled Chromium, for smoke, look and screenshots.
# - The whole history. The clone is shallow, which made `git pull --ff-only`
#   refuse and a merge with develop find two bases and conflicts that weren't.
# - `npm ci`, only when package-lock.json (or this script) changed since the
#   last one that succeeded. It also wires the commit hooks (`prepare`).
# What it prints goes into the session's context: one line, saying what's set.
set -euo pipefail
[ "${CLAUDE_CODE_REMOTE:-}" = "true" ] || exit 0
cd "${CLAUDE_PROJECT_DIR:-.}"

done=()
keep() { if [ -n "${CLAUDE_ENV_FILE:-}" ]; then echo "$1" >> "$CLAUDE_ENV_FILE"; fi; }
new_enough() {
  node -e 'const [a, b] = process.versions.node.split(".").map(Number); process.exit(a > 24 || (a === 24 && b >= 17) ? 0 : 1)' 2>/dev/null
}

if ! new_enough && [ -x /opt/node24/bin/node ]; then
  export PATH="/opt/node24/bin:$PATH"
  keep 'export PATH="/opt/node24/bin:$PATH"'
fi
if ! new_enough; then
  echo "Cloud setup: no Node 24.17 or later found, so npm ci was skipped; see the daily-run skill's step 1."
  exit 0
fi
done+=("Node $(node -v) first on PATH")

if [ -z "${CHROMIUM_PATH:-}" ]; then
  chrome=$(ls -d /opt/pw-browsers/chromium-*/chrome-linux64/chrome 2>/dev/null | sort -V | tail -n 1 || true)
  if [ -n "$chrome" ]; then
    keep "export CHROMIUM_PATH=\"$chrome\""
    done+=("CHROMIUM_PATH=$chrome")
  fi
fi

if [ "$(git rev-parse --is-shallow-repository 2>/dev/null)" = "true" ]; then
  if git fetch --quiet --unshallow origin >&2; then done+=("the clone's whole history fetched")
  else done+=("the clone is still shallow (fetching its history failed)"); fi
fi

hashes=node_modules/.session-start.sha256
if ! sha256sum --check --status "$hashes" 2>/dev/null; then
  rm -f "$hashes"
  npm ci --no-audit --no-fund --loglevel=error >&2
  sha256sum .claude/hooks/session-start.sh package.json package-lock.json > "$hashes"
  done+=("npm ci done")
else
  done+=("node_modules up to date")
fi

joined=$(printf '%s; ' "${done[@]}")
echo "Cloud setup (.claude/hooks/session-start.sh): ${joined%; }."
