#!/usr/bin/env bash
# Installs a browser on CI's machine: scripts/install-browser.sh chromium
#
# The system packages it needs come from Ubuntu's mirror, which once stopped
# partway through 140 MB without failing, and held a pull request for half an
# hour (#1334). They take a minute or so: each try has five, and there are
# two. What the first had fetched whole is kept for the second.
set -euo pipefail

browser=${1:?which browser: chromium or webkit}
limit=${INSTALL_LIMIT:-300}
root=$(cd "$(dirname "$0")/.." && pwd)

for try in 1 2; do
  # As root itself, for the limit to stop what it starts.
  if sudo env "PATH=$PATH" timeout --kill-after=15 "$limit" \
    node "$root/node_modules/playwright-core/cli.js" install-deps "$browser"; then
    exec node "$root/node_modules/playwright-core/cli.js" install "$browser"
  fi
  echo "The packages $browser needs didn't install (try $try of 2, $limit seconds at most)."
  # What a stopped try left half set up.
  sudo dpkg --configure -a || true
done
exit 1
