# Releases

Installers get the plugin from `main`. Day-to-day work merges into `dev`, the default branch, and reaches users only when a release merges `dev` into `main`.

## How it works

- **The marketplace entry pins the plugin to `main`.** In `.claude-plugin/marketplace.json`, the plugin's source is the `plugin/` folder of this repository at `ref: "main"`. A marketplace clone reads its catalog from whichever branch it cloned, but always installs the plugin's code from `main`. It installs only `plugin/`, so the dev tooling at the root never reaches users.
- **`version` drives updates.** Claude Code updates an installed plugin when `plugin/.claude-plugin/plugin.json`'s `version` changes, so every release bumps it. The **Release guard** CI job fails a pull request into `main` whose version isn't newer than the latest `v*` tag.
- **A merge into `main` is the release.** `.github/workflows/release.yml` tags the merge commit `vX.Y.Z` and publishes a GitHub release.
- **The release logic is shared.** The Release PR workflow, `release.yml` and the **Release guard** job call the `open-release-pr`, `publish-release` and `release-guard` actions of [slowdini/solo-developer-toolkit](https://github.com/slowdini/solo-developer-toolkit) at `@v0`. The workflows here hold only what is this repository's own: where the version lives and how to bump it.

## Cutting a release

1. Run the **Release PR** workflow with the new version, either from the Actions tab or from a shell:

   ```bash
   gh workflow run release-pr.yml -f version=X.Y.Z
   ```

   It bumps `plugin.json` on `dev`, pushes the bump, and opens a `dev` → `main` pull request titled "Release vX.Y.Z".

2. Replace everything in that pull request's body with the release notes, including the `<!-- release-notes:todo -->` marker on its first line. The body becomes the GitHub release's notes. If the marker is left in, the release uses GitHub's generated notes instead.
3. Once **Checks** and **Release guard** pass, merge with **Create a merge commit**. A squash or rebase merge gives `main` commits that `dev` doesn't have, and the next release pull request then conflicts.
4. `release.yml` tags `vX.Y.Z` and publishes the release.

`dev` doesn't need `main` merged back into it afterwards. `main` only gains merge commits, whose content `dev` already has.

## Hotfixes

To ship a fix without releasing everything on `dev`:

1. Branch `hotfix/<name>` from `main`.
2. Make the fix and bump `plugin.json`'s version in the same branch.
3. Open a pull request into `main` and merge it with a merge commit. The release is tagged as usual.
4. Merge `main` into `dev`, so `dev` has the fix and the new version.

## One-time setup

These are already in place. They're listed so they can be checked or rebuilt.

- **Default branch:** `dev`.
- **Ruleset on `dev`:**
  - Requires a pull request with one approval, and the **Checks** status check.
  - Blocks force pushes and deletion.
  - Repository admins can bypass it, which lets the Release PR workflow push its version bump.
- **Ruleset on `main`:**
  - Requires a pull request merged with a merge commit, and the **Checks** and **Release guard** status checks.
  - Blocks force pushes and deletion.
  - No bypass.
  - Neither ruleset requires branches to be up to date before merging.
- **`RELEASE_PR_TOKEN` secret:** a fine-grained personal access token limited to this repository, with read and write access to Contents and Pull requests. The Release PR workflow pushes and opens its pull request with it, because pushes and pull requests made with the default `GITHUB_TOKEN` don't trigger CI.
- **`RELEASE_PR_TOKEN_EXPIRES` variable:** the date the token runs out, as `YYYY-MM-DD`. GitHub doesn't show a secret's expiry, so this is what warns before the release workflow stops working. Set it again whenever the token is renewed.

## Trying unreleased work

Run a checkout of `dev` with `claude --plugin-dir /path/to/git-pane/plugin`. Installing from the marketplace always gives the latest release.
