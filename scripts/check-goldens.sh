#!/bin/sh
# Check the golden files against the GOLDEN.sha256 next to them. That file lists every
# golden file that may exist, so a change or an addition shows in its diff.
#
# After an intended change, run this in the directory of the file, test/golden/,
# test/golden/shopping/ or test/golden/recommend/. Leave out *.plist where there is none:
#   shasum -a 256 *.json *.plist > GOLDEN.sha256
# For jsonld/, regen-jsonld.js writes the file.
set -eu
cd "$(dirname "$0")/../test/golden"

for dir in . jsonld shopping recommend; do
  (
    cd "$dir"
    shasum -a 256 -c GOLDEN.sha256

    # `shasum -c` does not notice a file that is not in the list.
    for file in *.json *.plist; do
      [ -e "$file" ] || continue # a pattern without a match
      if ! grep -qxE "[0-9a-f]{64}  $file" GOLDEN.sha256; then
        echo "$dir/$file is not listed in GOLDEN.sha256" >&2
        exit 1
      fi
    done
  )
done
