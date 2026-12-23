# sluice-action

Run a [sluice](https://github.com/boomdrivedev/sluice) pool's claimed run
on GitHub's runner, and sign it with the workflow's own identity.
`boomdrivedev/sluice-action` runs the run, and its sign action,
`boomdrivedev/sluice-action/sign`, signs it. Each is the one sluice step
of its job.

These are the whole workflows, as `sluice init actions` writes them into
`.github/workflows/`. `sluice.yml` runs a claimed run that the leading
host dispatches, then signs it:

```yaml
# Written by `sluice init actions`: one run of a combination that no
# standing host takes, on the runner its system names, then its
# signature, each job one step of sluice's own action. The checks job
# holds no key, no identity token and no secret of sluice's; after the
# checks it leaves room, between its two `# sluice:` lines, for your own
# steps, which run in the checkout the checks ran in, $SLUICE_CHECKOUT,
# before the action's post step releases it. The sign job runs none of
# the combination's code, and signs only the keys its tree bears out with
# the job's own identity: a dispatch's claimed run, and each system's run
# of `sluice-pr` on a pull request's head. `sluice init actions --force`
# writes it again, keeping your own steps.
name: sluice
run-name: sluice ${{ inputs.claim || github.event.workflow_run.head_sha }}
on:
  workflow_dispatch:
    inputs:
      claim:
        description: The run's claim, pool/<pool>/<n>
        required: true
      branch:
        description: The branch the combination is of
        required: true
      combination:
        description: The combination's revision
        required: true
      system:
        description: The run's system, as the policy names it
        required: false
        default: ""
      runner:
        description: The runner the pool names for the system
        required: true
  workflow_run:
    workflows: [sluice-pr]
    types: [completed]
permissions: {}
jobs:
  checks:
    if: github.event_name == 'workflow_dispatch'
    runs-on: ${{ inputs.runner }}
    permissions:
      contents: read
    steps:
      - uses: boomdrivedev/sluice-action@v1
        id: sluice
      # sluice: your own steps, after the checks, in $SLUICE_CHECKOUT
      # sluice: end of your own steps
  sign:
    needs: checks
    if: ${{ !cancelled() }}
    runs-on: ubuntu-latest
    permissions:
      contents: read
      actions: read
      pull-requests: read
      id-token: write
      attestations: write
    steps:
      - uses: boomdrivedev/sluice-action/sign@v1
```

`sluice-pr.yml` runs a pull request's head on each system that the
pool's runners name:

```yaml
# Written by `sluice init actions`: a pull request's head run on each
# system the pool's runners name, its one step sluice's own action, with
# no secret and no identity token of sluice's. After the checks the job
# leaves room, between its two `# sluice:` lines, for your own steps,
# which run in the checkout the checks ran in, $SLUICE_CHECKOUT, before
# the action's post step releases it. `sluice`'s sign job signs the keys
# the head's tree bears out on each system, as on the signer's branch.
# `sluice init actions --force` writes it again, keeping your own steps.
name: sluice-pr
on: pull_request
permissions: {}
jobs:
  checks:
    strategy:
      fail-fast: false
      matrix:
        include: [{system: linux-x64, runner: ubuntu-24.04}] # the pool's runners
    runs-on: ${{ matrix.runner }}
    permissions:
      contents: read
    steps:
      - uses: boomdrivedev/sluice-action@v1
        id: sluice
        with:
          system: ${{ matrix.system }}
      # sluice: your own steps, after the checks, in $SLUICE_CHECKOUT
      # sluice: end of your own steps
```

Each job holds one step of a sluice action and no other step of
sluice's. Your own steps go between the two `# sluice:` lines of a checks
job. They run after the checks, in the checkout the checks ran in,
`$SLUICE_CHECKOUT`, before the action's post step releases it.
`sluice init actions --force` writes the workflows again and keeps your
own steps.

- `contents: read` lets the action clone the repository, and sluice fetch
  from it. A job that names its permissions is granted no other.
- `actions: read` lets the sign action read the checks job's report from
  the workflow run's artifacts.
- `pull-requests: read` lets the sign action read GitHub's list of a
  head commit's pull requests, which names the head's base.
- `id-token: write` lets the sign action sign with the job's own
  identity. The checks job is granted no identity token.
- `attestations: write` is granted by sluice's template, and the action
  does not use it: the signed result stays on the workflow run.

## Which commit a workflow names

A workflow names each action by its major version tag, `@v1`. Until `v1`
exists, it names the action at a commit of `main` by its full hash, in
place of `@v1`:

```yaml
      - uses: boomdrivedev/sluice-action@<full commit hash of main>
```

The sign action takes the same commit, as
`boomdrivedev/sluice-action/sign@<full commit hash of main>`.

## Versions and releases

timber versions the action, by the policy `.config/timber.toml`, and no
file of the tree carries a version:

1. Each push of `main` runs `.github/workflows/timber.yml`, whose one step
   is timber's action. Where the landing changed what a caller runs,
   `action.yml`, `sign/action.yml` or `action/**`, timber's publish names
   the action's next version from the conventional commits since the last
   one, the first `1.0.0`, and tags the commit that `main` landed
   `v<x.y.z>`. beta takes each version.
2. A person moves stable to a version that beta took. stable's apply makes
   the tag's GitHub release a draft, with the version's notes, and sets
   `v<major>` to the version's commit.
3. A maintainer publishes the draft from its page, with "Publish this
   Action to the GitHub Marketplace" chosen, which lists it. No workflow
   publishes a release.

Each version's `action/release.json` names the sluice that it installs
(below).

## The checks action

`boomdrivedev/sluice-action`, listed as **Sluice Checks**, runs one of
these, read from the event:

| Event | What it runs |
|---|---|
| `workflow_dispatch` | The dispatch's claim on its branch, its inputs `claim` and `branch`: `sluice job run --claim <claim> --branch <branch>` |
| `pull_request` | The pull request's head for its base branch, on the system that the input `system` names: `sluice job run --head <head> --branch <base> --system <system>` |

Any other event fails the step. The step refuses a wrong event, a wrong
input and a runner it does not run on before it downloads, writes or
runs anything.

It runs in this order:

1. It installs the sluice that the action pins (below), for the runner's
   machine, and checks its SHA-256.
2. It clones the repository into a folder of its own under `$RUNNER_TEMP`,
   at the run's commit, or the pull request's head.
3. It runs `sluice job setup`, and installs each setup that it answers,
   none where the pool names none (below).
4. It runs `sluice job run`. On a runner that GitHub hosts
   (`RUNNER_ENVIRONMENT` is `github-hosted`), it passes `--own-machine`,
   and on no other runner.
5. Its post step runs after every other step of the job, whatever they
   came to. It runs `sluice job release` with the same `--own-machine`,
   keeps the run's report on the workflow run, and removes the action's
   folder, and `/nix` where the action installed Nix.

No program that the action runs sees the action's inputs, the runner's
runtime token or the job's identity token request. The action saves no
cache.

### Inputs

| Input | Default | What it is |
|---|---|---|
| `system` | `''` | On a pull request, the system the head runs as, as the policy names it, such as `linux-x64`. A pull request needs it. A dispatch refuses it, since its claim names its system. |
| `token` | `${{ github.token }}` | The token for the action's clone of the repository, and for sluice's fetches from it. The clone's own configuration holds it, and no argument does. |

### Outputs

| Output | What it is |
|---|---|
| `checkout` | The checkout that the checks ran in, which the job's later steps run in and the post step releases. It is empty where the run kept no checkout. Each later step sees it as `SLUICE_CHECKOUT` too. |

### Runners

The action runs on Linux on X64 or ARM64, and on macOS on ARM64: the
runners that sluice publishes an archive for. It refuses any other
runner.

### Setups

The pool's policy names the setup of its machines, one name or a chain
such as `["devenv", "proto"]`, and `sluice job setup` answers it. The
answer gives each setup's version, the address of its archive for each
system, and the SHA-256 of each. The action keeps no list of its own. It
installs these setups:

| Setup | Runs on | What the action installs |
|---|---|---|
| `proto` | Linux on X64 or ARM64, macOS on ARM64 | proto's archive, into a proto home in the action's own folder. sluice's equipping of the checkout installs the checkout's `.prototools` pins there. |
| `nix` | Linux on X64 or ARM64 | Nix's archive, by its own installer, for the runner's user: no daemon, no channel and no change to a shell profile. |
| `devenv` | Linux on X64 or ARM64 | Nix, as above, and then devenv's store path from `cache.nixos.org`, only where that cache's key signed it. |

- **Digests:** a setup whose SHA-256 differs from the answer's fails the
  step, naming the archive or store path and both digests, and no checks
  run.
- **A chain:** the action installs the setups in their order, each with
  the ones before it on its `PATH`. It does not install a setup that an
  earlier one gives, such as devenv's own proto. It enters none of them:
  `sluice job run` does that in the checkout.
- **Later steps:** once every setup is checked, their folders are on the
  job's `PATH`, a later setup's before an earlier one's. Where the chain
  names proto, `PROTO_HOME` names its home. `sluice job run` and every
  later step of the job see both.
- **No setup:** a pool that names no setup gets none. Its checks run in
  the job's own environment. A pool whose checks need proto names it.
- **Nix:** Nix comes only from a pool that names `nix` or `devenv`. Its
  store is `/nix`, which the post step removes with the job. A runner that
  already holds a `/nix` is refused for such a pool, and its `/nix` is
  left as it was.
- **Refused first:** the action refuses a setup that it cannot install on
  the runner, such as `devenv` on macOS, before it downloads any setup,
  and no checks run.
- **A setup that fails:** where `sluice job setup` fails, or a setup of
  its answer cannot be installed, the step fails, and the run's artifact
  holds two files (below). `why` holds `could not start: ` and the words
  of the step's error, and `step` holds `setup`. sluice reads the run as
  one that could not start, and blames nobody for it.

## The sign action

`boomdrivedev/sluice-action/sign`, named **Sluice Sign**, runs none of
the combination's code and holds no key but one of its own for each
signature. It signs one of these, read from the event:

| Event | What it signs |
|---|---|
| `workflow_dispatch` | The dispatch's claimed run, from the artifact `sluice-run` of its own workflow run |
| `workflow_run` of `sluice-pr` | Each system's run of the pull request's head, from each artifact `sluice-run-<system>` of the triggering run |

For each run, it runs `sluice job sign`, which keeps only the keys that
the combination's tree bears out. Where `sluice job sign` writes
subjects, the action signs their in-toto statement keylessly, with the
job's own identity:

- A public repository is signed through Sigstore's public-good instance,
  and its transparency log holds the entry.
- A private or internal repository is signed through GitHub's own
  instance, with a timestamp from its timestamp authority.

A head's base comes from GitHub's list of the head commit's pull
requests, which holds a closed pull request as well as an open one: the
one base of those whose head is the run's head branch of its head
repository. Where they name no base, or two, the step fails, saying so,
and signs nothing. A head whose repository is not the workflow's own is
a fork's, so the action signs nothing of it, says so and passes. Neither
is read from an artifact, which the pull request's code could write.

### Inputs

| Input | Default | What it is |
|---|---|---|
| `token` | `${{ github.token }}` | The token for the action's clone, for its reads of the workflow runs' artifacts, and for its read of a head commit's pull requests. It needs `actions: read` and `pull-requests: read`. |

The sign action gives no output.

## The artifacts

The actions leave each report and each signed result on the workflow
run. They write no record and push nothing. The leading host reads each
signed result.

| Artifact | Kept by | Holds |
|---|---|---|
| `sluice-run` | The checks action, on a dispatch | The run's report, as `sluice job run` and `sluice job release` left it. Where the setup failed, `why`, which says why the run could not start, and `step` |
| `sluice-run-<system>` | The checks action, on a pull request | The same, for a head's run on `<system>`, with `why` and `step` where its setup failed |
| `sluice-signed` | The sign action, on a dispatch | `bundle.json`, the Sigstore bundle of the claimed run's statement |
| `sluice-signed-<system>` | The sign action, on a `sluice-pr` run | `bundle.json`, for the head's run on `<system>` |

## The pin

`action/release.json` pins the one sluice that each action installs, and
the SHA-256 of each of its three archives:

```json
{
  "sluice": "<x.y.z>, or a fix build's sluice-<commit>",
  "assets": {
    "sluice-x86_64-linux.tar.gz": "<sha-256>",
    "sluice-aarch64-linux.tar.gz": "<sha-256>",
    "sluice-aarch64-darwin.tar.gz": "<sha-256>"
  }
}
```

A version `<x.y.z>` names the sluice release tagged `v<x.y.z>`. A stuck
release's fix build is named by its prerelease's tag, `sluice-<commit>`,
as it is. The action refuses an archive whose SHA-256 differs from the
pin's, and runs nothing.

The pin moves by an ordinary commit through sluice's gate. In the
repository's shell, run:

```sh
devenv shell -- node action/scripts/pin.ts <x.y.z or sluice-commit>
```

The script downloads the three archives of that release, refuses a
release that lacks any of them, and writes `action/release.json`. It
writes no other file, and makes no commit and no tag. The gate's task
`action:release` holds the pin's form, and refuses `0.0.0`.
