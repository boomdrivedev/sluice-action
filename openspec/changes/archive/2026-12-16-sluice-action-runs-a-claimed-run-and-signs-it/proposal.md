# Proposal

## Why

sluice runs in a GitHub Actions workflow only by its own action:
`boomdrivedev/sluice-action` runs a claimed run's checks, and
`boomdrivedev/sluice-action/sign` signs them, each the one sluice step of
its job (`sluice-runs-in-a-workflow-by-its-own-action@fbaccfb06e52`,
`a-tool-runs-in-a-workflow-only-as-one-step-of-its-own-action@12e7e66d6bbd`).
sluice's bolt `sluice-runs-a-pool-by-its-own-action` already writes
`sluice.yml` and `sluice-pr.yml` as those two steps, and gives the actions
`sluice job setup` and `--own-machine`. This repository holds only the
kit, so no pool's workflow can run yet.

## What Changes

- Two Node 24 actions in TypeScript, run as they are tagged, with no
  build and no runtime dependency, as timber-action is: `action.yml` at
  the root, the checks action, and `sign/action.yml`, the sign action.
- Each action installs the sluice that `action/release.json` pins: the
  archive for the runner's machine, checked by its SHA-256. The pin names
  a sluice release by its version, or a stuck release's fix build by its
  prerelease tag
  (`a-tools-workflows-run-its-release-or-a-stuck-releases-fix-build`,
  still proposed). While no sluice release has `sluice job setup`, main
  pins the fix build that ops makes from sluice's bolt. A gate task holds
  the pin, and a script moves it by an ordinary commit.
- The checks action reads the run from the event: a dispatch's claim and
  branch, or a pull request's head and base with its input `system`. It
  refuses every wrong input before its first download, file or process.
- It clones the repository, asks `sluice job setup` for the pool's setup,
  and installs each setup from the release that `action/setups.json`
  pins, checked by its digest. It puts the setup on the job's `PATH` for
  every later step (`a-pool-names-the-setup-of-its-machines@51b44af9a58d`).
  It knows `proto`, and refuses `nix` and `devenv` naming what it knows.
- It runs `sluice job run`, passing `--own-machine` where
  `RUNNER_ENVIRONMENT` is `github-hosted`, and on no other runner
  (`a-pools-runner-holds-the-sandbox-as-the-runs-own-machine@0ca915b0a864`).
  It sets the output `checkout` and `SLUICE_CHECKOUT` for the
  repository's own steps. No program that it runs sees its inputs or the
  runner's runtime and identity tokens.
- Its post step runs `sluice job release` after every other step,
  whatever they came to, with the same `--own-machine`
  (`a-pools-job-releases-its-checkout-before-it-ends@c9fef31c91e1`). It
  then keeps the run's report on the workflow run as the artifact
  `sluice-run`, or `sluice-run-<system>` for a head, and removes
  everything that it wrote. It keeps no cache that a later run restores.
- The sign action runs none of the combination's code and holds no key
  (`a-launched-run-runs-in-one-job-and-is-signed-in-another@f2ca38c4e15a`).
  It takes a dispatch's report, or each system's report of a `sluice-pr`
  run, and runs `sluice job sign`. It signs each statement keylessly
  with the workflow's own identity, through the Sigstore instance that
  GitHub uses for the repository. It leaves each signed result on the
  workflow run as the artifact `sluice-signed`, or
  `sluice-signed-<system>`, and writes no record
  (`the-leading-host-records-a-pools-signed-result@46f640ae22ba`).
- Both actions carry Marketplace metadata, `Sluice Checks` and
  `Sluice Sign`, and the README shows a repository's whole workflows, as
  `sluice init actions` writes them
  (`timbers-action-is-a-github-marketplace-action@ce4e1f263377`).
- The action is a moon project of its own, `action`, with its format,
  lint, typecheck, pin check and test tasks. Node, TypeScript, Biome and
  actionlint come into the kit.
- Three decisions are proposed to Boom: the listing's name and branding,
  the signed result's artifact on the workflow run, and a family action
  in TypeScript with no build and no runtime dependency.

## Capabilities

### New Capabilities

- `sluice-install`: the sluice that `action/release.json` pins, a release
  or a fix build, the archive for the runner's machine and its digest,
  the version that the install writes, and the pin's check and move.
- `pool-setup`: the setup that the claimed run's pool names, read from
  sluice, the pinned proto that installs it, and the setup on the job's
  `PATH`, with no Nix and no cache.
- `claimed-run`: what the checks action reads from the event and its
  inputs, its clone, `sluice job run` on the run's own machine, the
  variables that its programs see, and its outputs.
- `checkout-release`: the post step's release of the checkout, the
  report that it keeps on the workflow run, and the removal of the run's
  folder.
- `run-signing`: what the sign action signs and from which reports, the
  keyless signature with the workflow's identity, and the signed result
  that it leaves on the workflow run.
- `marketplace-action`: what each action's metadata says to GitHub's
  Marketplace, and the README's whole workflows.

### Modified Capabilities

None. The repository has no specs yet.

## Impact

- New: `action.yml`, `sign/action.yml`, the action's code, scripts and
  tests under `action/`, `action/release.json`, `action/setups.json`,
  `biome.json`, and the README.
- Changed: `.prototools` (Node), `.moon/toolchains.yml`,
  `.moon/workspace.yml`, `moon.yml`, `devenv.nix` (Biome, actionlint),
  `treefmt.nix` and `.gitignore`.
- Callers: the workflows that sluice's `sluice init actions` writes, and
  the leading host's read of each signed result, which sluice builds.

## Out of scope

Each of these waits on work outside this change:

- **The action's versions, tags and Marketplace listing.** timber's
  publish names and tags each version on a commit that main landed
  (`a-versions-tag-names-the-commit-that-main-landed@ade12a012b73`). A
  later change of this repository, `sluice-actions-versions-are-named-by-timbers-publish`,
  adds `.config/timber.toml`, `cliff.toml`, the publish and the
  major-tag workflows. It waits on timber-action's bolt
  `timber-actions-release-tags-a-commit-that-main-landed`, which settles
  that shape, and on a timber release whose publish runs on a runner with
  no moon (`a-publish-runs-no-build-tool@7a55a947d341`). Until then a
  workflow names the action at a commit of main by its full hash. The
  first listing is the owner's act.
- **The setups `nix` and `devenv`.** These wait on a later change of this
  repository that installs Nix and devenv from their own releases, once
  a pool names one. The flake's pool will be the first
  (`the-flakes-merge-gate-builds-each-system-and-boots`).
- **The repository's licence and its dependency licence check.** These
  wait on a change of its own, `sluice-action-is-licensed-mit-or-apache-2-0`,
  as timber-action's was.
- **The leading host's read of the signed result.** sluice adds it in
  `the-leading-host-records-a-pools-signed-result` on its bolt
  `sluice-runs-a-pool-by-its-own-action`, from the artifact that this
  change leaves.
- **The fix build.** ops builds it from that bolt's head, with `sluice
  job setup` and `--own-machine` on `job run` and `job release`, and
  publishes it as a prerelease of `boomdrivedev/sluice`. This change pins
  it, and a later commit moves the pin to sluice's next release.
- **Runners other than Linux on X64 or ARM64 and macOS on ARM64,** for
  which sluice publishes no archive.
