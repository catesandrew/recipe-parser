#!/bin/sh
# Check that this commit is ready to be released. It changes nothing on npm or GitHub.
#
#   npm run release:check             also checks the v* tags of this commit
#   npm run release:check -- v1.0.0   checks this tag instead
#
# See docs/RELEASING.md.
set -eu
cd "$(dirname "$0")/.."

# The npm account that owns the package.
owner=catesandrew
registry=https://registry.npmjs.org/

scratch=$(mktemp -d)
trap 'rm -rf "$scratch"' EXIT
# Use no npm credentials: read an empty user config.
: >"$scratch/empty.npmrc"

failed=0
ok() { echo "ok - $1"; }
fail() {
  echo "not ok - $1" >&2
  failed=1
}

name=$(node -p "require('./package.json').name")
version=$(node -p "require('./package.json').version")

# The changelog: "## [1.0.0] - 2026-01-31".
heading=$(grep -m 1 -F "## [$version]" CHANGELOG.md || true)
released=${heading#"## [$version] - "}
if [ -z "$heading" ]; then
  fail "CHANGELOG.md has no heading for $version"
elif [ "$released" = Unreleased ]; then
  fail "CHANGELOG.md still says Unreleased for $version: replace it with the release date"
elif ! node -e '
  const [date, today] = process.argv.slice(1);
  const time = Date.parse(date);
  const valid =
    /^\d{4}-\d{2}-\d{2}$/.test(date) &&
    !Number.isNaN(time) &&
    new Date(time).toISOString().startsWith(date);
  process.exit(valid && date <= today ? 0 : 1);
' -- "$released" "$(date -u +%F)"; then
  fail "CHANGELOG.md needs a date, today (UTC) or earlier, for $version: $heading"
else
  ok "CHANGELOG.md dates $version $released"
fi

# The tag.
if [ $# -gt 0 ]; then
  tags=$1
elif [ "${GITHUB_REF_TYPE:-}" = tag ]; then
  tags=$GITHUB_REF_NAME
else
  tags=$(git tag --points-at HEAD --list 'v*')
fi
if [ -z "$tags" ]; then
  ok "no tag yet: it must be v$version"
elif [ "$tags" = "v$version" ]; then
  ok "the tag is v$version"
else
  fail "the tag must be v$version, not: $tags"
fi

# The working tree.
changes=$(git status --porcelain)
if [ -z "$changes" ]; then
  ok 'the working tree is clean'
else
  fail "the working tree has changes:
$changes"
fi

# The package contents: all of dist/, and these four files.
npm run build >"$scratch/build.log" 2>&1 || {
  cat "$scratch/build.log" >&2
  exit 1
}
npm pack --dry-run --json --ignore-scripts --userconfig "$scratch/empty.npmrc" \
  >"$scratch/pack.json"
node -e '
  const [pack] = JSON.parse(fs.readFileSync(process.argv[1], "utf8"));
  for (const { path } of pack.files) console.log(path);
' -- "$scratch/pack.json" >"$scratch/files"
LC_ALL=C sort "$scratch/files" >"$scratch/actual"
{
  printf '%s\n' CHANGELOG.md LICENSE README.md package.json
  find dist -type f
} | LC_ALL=C sort >"$scratch/expected"
if diff "$scratch/expected" "$scratch/actual" >"$scratch/diff"; then
  ok "the package has the $(($(wc -l <"$scratch/actual"))) expected files"
else
  fail "the package contents are wrong (< is missing, > is unexpected):
$(cat "$scratch/diff")"
fi

# The registry.
if npm view "$name" name version versions maintainers --json \
  --userconfig "$scratch/empty.npmrc" --registry "$registry" \
  >"$scratch/view.json" 2>"$scratch/view.log"; then
  # shellcheck disable=SC2016 # The ${} are JavaScript.
  if message=$(node -e '
    const [file, owner, version] = process.argv.slice(1);
    const view = JSON.parse(fs.readFileSync(file, "utf8"));
    const owners = [view.maintainers].flat().map((m) => m.name ?? m.split(" ")[0]);
    const owned = owners.includes(owner);
    const published = [view.versions].flat().includes(version);
    if (!owned) console.log(`${view.name} belongs to someone else on npm: ${owners}`);
    else if (published) console.log(`${view.name}@${version} is already on npm`);
    else console.log(`${owner} owns ${view.name} on npm, latest is ${view.version}`);
    process.exit(owned && !published ? 0 : 1);
  ' -- "$scratch/view.json" "$owner" "$version"); then
    ok "$message"
  else
    fail "${message:-cannot read the answer of the npm registry}"
  fi
elif grep -q E404 "$scratch/view.json" "$scratch/view.log"; then
  ok "$name is not on npm: the name is available"
else
  fail "cannot ask the npm registry about $name:
$(cat "$scratch/view.log")"
fi

exit "$failed"
