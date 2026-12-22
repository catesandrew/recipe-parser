#!/bin/sh
# Check the golden files against test/golden/GOLDEN.sha256. That file lists every
# golden file that may exist, so a change or an addition shows in its diff.
#
# After an intended change, run this in test/golden/:
#   shasum -a 256 *.json *.plist > GOLDEN.sha256
set -eu
cd "$(dirname "$0")/../test/golden"

shasum -a 256 -c GOLDEN.sha256

# `shasum -c` does not notice a file that is not in the list.
for file in *.json *.plist; do
  if ! grep -qxE "[0-9a-f]{64}  $file" GOLDEN.sha256; then
    echo "$file is not listed in GOLDEN.sha256" >&2
    exit 1
  fi
done
