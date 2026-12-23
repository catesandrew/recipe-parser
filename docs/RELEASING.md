# Releasing

`.github/workflows/release.yml` publishes to npm when a `v*` tag is pushed. A published
version cannot be replaced, and its number can never be used again.

A real publish needs a tag whose commit is on `master`. The workflow stops a manual run
from a branch with `dry_run` off, and a tag on a side branch, before it makes a tarball.

## What the workflow does

It has three jobs. `publish` needs both of the others:

- `check` runs `release:check` and every gate. The tests and linters run most of the code
  of the dependencies, so nothing from this job is published.
- `pack` checks that the tag is on `master`, installs the dependencies without their
  install scripts, builds, and packs the package once. It uploads the artifact `package`:
  the tarball, such as `recipe-parser-1.0.0.tgz`, and its SHA-256 in a file next to it.
  It also passes the file name and the hash to `publish` as job outputs.
- `publish` can request an npm identity (`id-token: write`, its only permission). It has
  no checkout and installs nothing. It runs in the GitHub environment `npm`, so it waits
  for an approval. Then it downloads the artifact, compares the tarball with the hash from
  `pack`, and publishes that file with `npm publish <tarball> --provenance`.

What this protects, and what it does not:

- The hash proves that `publish` has the file that `pack` made. Code that runs in `check`
  cannot replace it.
- The hash does not prove that the file is good. The build runs code of the dependencies
  (tsup and what it loads). If one of them is compromised, it can change `dist/` before
  the package is packed, and the hash then matches the bad tarball.
- `check` tests its own build of the same commit, not the tarball itself.
- The provenance on npm names the repository, the commit and the workflow run that
  published the tarball. It does not show that the build was clean either.

The defenses against a compromised build are the lockfile, a review of its changes, and a
look at the tarball before you approve `publish` (see [Rehearse](#rehearse)).

npm requires `repository.url` in `package.json` to match the repository.

## Once: configure GitHub and npm

All of this is required before the first run, and none of it is in the repository. Do the
GitHub part first: a run that names a missing environment creates it without any
protection.

### GitHub: the environment

In the repository, open **Settings > Environments > New environment**:

- name: `npm`
- **Required reviewers**: `catesandrew`. Leave **Prevent self-review** off while there is
  only one maintainer, or nobody can approve.
- **Allow administrators to bypass configured protection rules**: off
- **Deployment branches and tags**: **Selected branches and tags**, with two rules:
  - ref type **Tag**, name pattern `v*`, for releases
  - ref type **Branch**, name pattern `master`, for dry runs

Dry runs use the environment as well, and need an approval, because npm checks the name of
the environment when the workflow logs in. The rule for `master` does not permit a real
publish from it: `pack` stops that.

### GitHub: the tags

Pushing a `v*` tag starts a release, so restrict who can do it. Open **Settings > Rules >
Rulesets > New ruleset > New tag ruleset**:

- enforcement status: **Active**
- bypass list: **Repository admin**
- target tags: include by pattern `v*`
- rules: **Restrict creations**, **Restrict updates** and **Restrict deletions**

### npm: the trusted publisher

With [trusted publishing](https://docs.npmjs.com/trusted-publishers), npm accepts the
workflow itself, so no token is stored. The npm account `catesandrew` owns
`recipe-parser` (0.1.0 and 0.1.1 are from 2014), so this can be done before 1.0.0:

1. Merge `release.yml` to `master`.
2. On npmjs.com, open the settings of the `recipe-parser` package and find
   **Trusted Publisher**. Choose **GitHub Actions** and enter:
   - organization or user: `catesandrew`
   - repository: `recipe-parser`
   - workflow filename: `release.yml`
   - environment name: `npm`
   - allowed actions: allow `npm publish`
3. Check the values. npm does not verify them when you save them.

After the first release from the workflow, disallow tokens under **Publishing access** in
the same settings.

### Only if trusted publishing cannot be used

The workflow falls back to the secret `NPM_TOKEN`. Create a granular access token on
npmjs.com:

- permissions: read and write, for the package `recipe-parser` only
- **Bypass two-factor authentication**: on. Without it, the publish asks for a one-time
  password and fails.
- expiration: as short as possible. npm limits the lifetime of tokens that can write, so
  expect to replace the token before a later release.

The package settings must still allow tokens under **Publishing access**. Store the token
in the environment, not in the repository, so that only an approved job can read it, and
delete it when trusted publishing works:

```sh
gh secret set NPM_TOKEN --repo catesandrew/recipe-parser --env npm # asks for the value
```

## Rehearse

A dry run runs all three jobs, and `publish` waits for your approval. It skips only the
tag guard, `release:check` and the upload to npm:

```sh
gh workflow run release.yml --repo catesandrew/recipe-parser --ref master -f dry_run=true
```

To inspect the tarball before you approve `publish`, in a dry run or a release, download
the artifact of the run. `gh run list` shows the run id:

```sh
gh run list --repo catesandrew/recipe-parser --workflow release.yml
gh run download <run-id> --repo catesandrew/recipe-parser --name package --dir package
```

**Read the log of the Publish step, even when the run is green.** A dry run tries to log in
to npm through trusted publishing, but a failure is only a warning:

```text
This command requires you to be logged in to https://registry.npmjs.org/ (dry-run)
```

With this warning, a real publish would fail: check the trusted publisher and the name of
the environment. This only works while `NPM_TOKEN` is not set, because the token hides the
warning. Without the warning, the login works, but only a real publish proves the rest.

A dry run fails with `You cannot publish over the previously published versions` when the
version in `package.json` is already on npm. So rehearse a later release after its version
bump is on `master`. Between a release and the next bump, expect that failure.

## Before tagging

- [ ] The GitHub environment `npm` exists, with `catesandrew` as the required reviewer, and
      with deployment rules for the tags `v*` and the branch `master` only.
- [ ] The tag ruleset for `v*` is active.
- [ ] The trusted publisher is configured on npmjs.com, with `npm` as the environment name.
- [ ] A dry run on `master` passes, after the release pull request is merged:

  ```sh
  gh workflow run release.yml --repo catesandrew/recipe-parser --ref master -f dry_run=true
  ```

- [ ] The log of its Publish step does not say `requires you to be logged in`.
- [ ] The date in `CHANGELOG.md` is the day of the tag, in UTC. If not, change it through a
      pull request first. `release:check` accepts any date that is not in the future.
- [ ] `npm run release:check -- v1.0.0` passes on an up-to-date `master`.

Then tag the commit, as in step 3 below:

```sh
git tag -a v1.0.0 -m "v1.0.0"
git push origin v1.0.0 # publishes the package
```

## Release

The commands use 1.0.0.

1. On a branch, prepare the files:
   - `CHANGELOG.md`: replace `Unreleased` in `## [1.0.0] - Unreleased` with the date, as
     `YYYY-MM-DD` in UTC. Check that the known issues are current, and that the last lines
     link the version to its tag.
   - `package.json`: for a later version, run
     `npm version <version> --no-git-tag-version`.

2. Commit, check, and merge the branch through a pull request:

   ```sh
   git add CHANGELOG.md package.json package-lock.json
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

4. Approve `publish` on the page of the run when `check` and `pack` have passed. Watch the
   workflow, then check the result:

   ```sh
   gh run watch --repo catesandrew/recipe-parser
   npm view recipe-parser version dist-tags
   ```

Any failure in `check` or `pack` stops the workflow before `publish` starts.

## When something goes wrong

The npm commands below run on your machine, not in the workflow. They need `npm login` as
`catesandrew`, and npm asks for two-factor authentication.

**The workflow failed before the publish.** Nothing is on npm. For a problem outside the
code, such as the trusted publisher settings, run the failed job again. Otherwise, fix
the code on `master`, delete the tag, and tag the fixed commit:

```sh
git push origin --delete v1.0.0
git tag --delete v1.0.0
```

**A bad version is on npm.** Release a fixed version, and deprecate the bad one. This is
the safe route: it breaks no install, has no time limit, and can be undone.

```sh
npm deprecate recipe-parser@1.0.0 "Broken: use 1.0.1"
```

Until the fix is out, `latest` can point to the previous version:

```sh
npm dist-tag add recipe-parser@0.1.1 latest
```

**The version must disappear**, for example because it contains a secret. Revoke the
secret first: a copy of the package can exist elsewhere. Unpublishing cannot be undone, the
version number stays used, and npm
[restricts it](https://docs.npmjs.com/policies/unpublish):

- within 72 hours of the publish: only if no other package on npm depends on this one
- later: only if, in addition, it had fewer than 300 downloads in the last week and has a
  single owner

Otherwise, deprecate the version.

```sh
npm unpublish recipe-parser@1.0.0
```
