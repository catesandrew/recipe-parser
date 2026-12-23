# Releasing

`.github/workflows/release.yml` publishes to npm when a `v*` tag is pushed. A published
version cannot be replaced, and its number can never be used again.

A real publish needs a tag whose commit is on `master`. The workflow stops a manual run
from a branch with `dry_run` off, and a tag on a side branch, before it builds anything.

## What the workflow does

It has two jobs, so that the code of the dependencies never runs where it could publish:

- `build` can only read the repository. It checks the tag, installs the dependencies, runs
  `release:check` and every gate, and packs the package once. It uploads the artifact
  `package`: the tarball, such as `recipe-parser-1.0.0.tgz`, and its SHA-256 in a file
  next to it. It also passes the file name and the hash to the next job.
- `publish` can request an npm identity (`id-token: write`). It has no checkout and
  installs nothing. It downloads the artifact, compares the tarball with the hash from
  `build`, and publishes that file with `npm publish <tarball> --provenance`.

The provenance on npm names the repository, the commit and the workflow run that published
the tarball. npm requires `repository.url` in `package.json` to match the repository. The
provenance does not describe the build itself: the hash links the two jobs.

## Once: configure trusted publishing

With [trusted publishing](https://docs.npmjs.com/trusted-publishers), npm accepts the
workflow itself, so no token is stored. The npm account `catesandrew` owns
`recipe-parser` (0.1.0 and 0.1.1 are from 2014), so this can be done before 1.0.0:

1. Merge `release.yml` to `master`.
2. On npmjs.com, open the settings of the `recipe-parser` package and find
   **Trusted Publisher**. Choose **GitHub Actions** and enter:
   - organization or user: `catesandrew`
   - repository: `recipe-parser`
   - workflow filename: `release.yml`
   - environment name: leave it empty
   - allowed actions: allow `npm publish`
3. Check the values. npm does not verify them until the first publish.

After the first release from the workflow, disallow tokens under **Publishing access** in
the same settings.

If trusted publishing cannot be used, store a granular npm token, with write access to
this package only, as the repository secret `NPM_TOKEN`. The workflow falls back to it:

```sh
gh secret set NPM_TOKEN --repo catesandrew/recipe-parser # asks for the value
```

## Rehearse

A dry run runs both jobs. It skips only the tag guard, `release:check` and the upload to
npm:

```sh
gh workflow run release.yml --repo catesandrew/recipe-parser --ref master -f dry_run=true
```

To inspect the tarball that a release would publish, download the artifact of the run.
`gh run list` shows the run id:

```sh
gh run list --repo catesandrew/recipe-parser --workflow release.yml
gh run download <run-id> --repo catesandrew/recipe-parser --name package --dir package
```

A dry run does not prove that npm accepts the trusted publisher. Only a real publish does.

## Release

The commands use 1.0.0.

1. On a branch, prepare the files:
   - `CHANGELOG.md`: replace `Unreleased` in `## [1.0.0] - Unreleased` with the date, as
     `YYYY-MM-DD`. Check that the known issues are current.
   - `README.md`: for 1.0.0, replace "The package is not on npm yet" and the clone
     instructions under Install with `npm install recipe-parser`.
   - `package.json`: for a later version, run
     `npm version <version> --no-git-tag-version`.

2. Commit, check, and merge the branch through a pull request:

   ```sh
   git add CHANGELOG.md README.md package.json package-lock.json
   git commit -m "Release 1.0.0"
   npm run release:check
   ```

3. Tag the merged commit. **Pushing the tag publishes the package.**

   ```sh
   git switch master
   git pull --ff-only
   npm run release:check -- v1.0.0
   git tag -a v1.0.0 -m "v1.0.0"
   git push origin v1.0.0
   ```

4. Watch the workflow, then check the result:

   ```sh
   gh run watch --repo catesandrew/recipe-parser
   npm view recipe-parser version dist-tags
   ```

Any failure in `build` stops the workflow before `publish` starts.

## When something goes wrong

**The workflow failed before the publish.** Nothing is on npm. For a problem outside the
code, such as the trusted publisher settings, run the failed job again. Otherwise, fix
the code on `master`, delete the tag, and tag the fixed commit:

```sh
git push origin --delete v1.0.0
git tag --delete v1.0.0
```

**A bad version is on npm.** Release a fixed version, and deprecate the bad one:

```sh
npm deprecate recipe-parser@1.0.0 "Broken: use 1.0.1"
```

Until the fix is out, `latest` can point to the previous version:

```sh
npm dist-tag add recipe-parser@0.1.1 latest
```

**The version must disappear**, for example because it contains a secret. Revoke the
secret first. npm restricts
[unpublishing](https://docs.npmjs.com/policies/unpublish), and it cannot be undone:

```sh
npm unpublish recipe-parser@1.0.0
```
