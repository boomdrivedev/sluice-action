# Design

## Context

This repository holds only the kit: devenv, moon's root project with
treefmt and statix, sluice, flume and OpenSpec. See proposal.md for why
and for what waits on other work.

What the actions build on:

- **sluice's side**, on sluice's bolt `sluice-runs-a-pool-by-its-own-action`
  (its archived change `sluice-runs-in-a-workflow-by-its-own-action`,
  "What the actions take from sluice"):

  | The action | What it runs of sluice's, in the job's clone |
  |---|---|
  | checks, before the run | `sluice job setup --branch <b> [--claim <c>] --json`, printing `{"pool":"github","setup":["proto"]}`, exit 1 with why where the policy names no such pool |
  | checks, the run | `sluice job run --claim <c> --branch <b>`, or `--head <h> --branch <b> --system <s>`, with `--out <dir> --checkout <file> [--own-machine]`; exit 0 once the report is kept, 3 where the run reported nothing |
  | checks, its post step | `sluice job release --checkout <file> --out <dir> [--own-machine]`; exit 1 where the release failed, 0 where the file does not exist |
  | sign | `sluice job sign --claim <c> --branch <b>`, or `--head <h> --branch <base> --system <s>`, with `--from <dir> --out <sign>`; it writes `subjects` (as `sha256sum` writes them), `predicate-type` and `predicate.json`, or no subjects |

  The checkout file's first line is the checkout's path. `sluice job
  release --own-machine` comes from the fix
  `sluice-runs-a-pool-by-its-own-action--job-release-binds-the-runs-own-machine`.
  sluice reads its version from `sluice.version` beside its binary.
- **The workflows** that `sluice init actions` writes on that bolt:
  `sluice.yml`, with a `checks` job (`contents: read`) on a dispatch and
  a `sign` job (`contents: read`, `actions: read`, `id-token: write`,
  `attestations: write`) on a dispatch and on the end of a `sluice-pr`
  run; and `sluice-pr.yml`, a `checks` job for each system with `with:
  system: ${{ matrix.system }}`.
- **sluice's archives**: `sluice-x86_64-linux.tar.gz`,
  `sluice-aarch64-linux.tar.gz` and `sluice-aarch64-darwin.tar.gz`, each
  holding `sluice` and `wt-submit` at its top, on a release `v<x.y.z>` or
  a fix build's prerelease `sluice-<commit>`, as `sluice-e181483` is. No
  release carries `sluice job setup` yet.
- **sluice's verification** (`crates/sluice/src/profiles/github/keyless.rs`):
  a Sigstore bundle whose DSSE envelope holds an in-toto statement under
  `application/vnd.in-toto+json`, verified against the public-good root
  where it holds a transparency log entry, and against GitHub's where it
  holds a timestamp and none, its certificate's identity the workflow on
  its ref, issued by `https://token.actions.githubusercontent.com`.
- **timber-action**, the family's first action
  (`boomdrivedev/timber-action`): TypeScript on Node 24 with no build and
  no runtime dependency, one seam `System` for every effect, its fake and
  one seam suite, a run folder under `$RUNNER_TEMP` removed by the main
  and post steps, the pin `action/release.json` and the gate task
  `action:release`, `action/setups.json`, Biome and actionlint pinned by
  devenv, and the moon project `action`.

## Goals / Non-Goals

**Goals:**

- Each refusal of the event, the inputs, the pins and the runner comes
  before the first download, file or process.
- No check, and no program of the sign job, can obtain the job's
  identity, the runner's runtime token or the action's inputs.
- The logic is proved by unit tests that start no process
  (`logic-is-tested-as-units-and-few-tests-run-the-binary`), each input's
  refusals by one table of cases
  (`wrong-input-is-one-table-of-cases-for-each-input`), and the effects by
  one seam suite that the fake runs too
  (`a-fake-is-proved-by-its-seams-suite-alone`).
- The same shape as timber-action wherever the two do the same thing.

**Non-Goals:**

- No sluice logic in the actions: they read no policy, no record and no
  report. sluice answers each.
- No sluice or setup other than the pinned ones, and no input that names
  one.

## Decisions

### 1. Two Node 24 actions in TypeScript, with no build and no dependency

`action.yml` declares `runs.using: node24`, `main:
action/src/main.ts` and `post: action/src/post.ts`. `sign/action.yml`
declares `main: ../action/src/sign-main.ts` and `post:
../action/src/sign-post.ts`, as timber-action's `push/action.yml` names
its entry. Node runs the TypeScript by stripping its types. The code
imports only `node:` modules, and writes the runner's workflow commands
itself: `$GITHUB_OUTPUT`, `$GITHUB_ENV`, `$GITHUB_PATH`, `$GITHUB_STATE`,
`::add-mask::` and `::error::`. `action/tsconfig.json` and
`action/package.json` are timber-action's, its dev dependencies
`typescript`, `@types/node` and `yaml` at the same versions, and no
`version`.

- Not taken: a composite action that uses `actions/upload-artifact`,
  `actions/download-artifact` and `actions/attest`. A composite action
  has no post step, so the release could not follow the repository's own
  steps, and it has no loop, so one sign job could not sign each
  system's run of a head.
- Not taken: bundling `@actions/artifact` and `@sigstore/sign` into
  `dist/`. A build output then stands in every commit beside its
  sources, as timber-action's decision 1 refused.
- Not taken: `cosign` downloaded to sign. The action installs sluice and
  the pool's setup, and nothing else
  (`a-tool-runs-in-a-workflow-only-as-one-step-of-its-own-action@12e7e66d6bbd`).

### 2. Logic in pure modules, effects behind one seam

As timber-action's decision 2. `System` holds every effect: the
environment and the event file; an HTTP request (method, address,
headers, body) answering its status, headers and bytes, following no
redirect; running a program with an argument list, an environment and a
folder, never through a shell, passing on the step's SIGINT and SIGTERM;
files with a mode, folders and their removal; the log; and the runner's
files `GITHUB_OUTPUT`, `GITHUB_ENV`, `GITHUB_PATH` and `GITHUB_STATE`.
Its real profile is `node-system.ts`, its fake `system.fake.ts`, and one
seam suite, `system.seam.test.ts`, runs both against a local HTTP server
on `127.0.0.1` and a real program.

`checks-run.ts`, `checks-post.ts` and `sign-run.ts` tie the modules
together through `System`. The entries `main.ts`, `post.ts`,
`sign-main.ts` and `sign-post.ts` only build `NodeSystem` and call them.

### 3. The pin names a release or a fix build

`action/release.json` is the actions' pin of sluice, as
timber-action's is of timber:

```json
{
  "sluice": "sluice-<commit>",
  "assets": {
    "sluice-x86_64-linux.tar.gz": "<sha-256>",
    "sluice-aarch64-linux.tar.gz": "<sha-256>",
    "sluice-aarch64-darwin.tar.gz": "<sha-256>"
  }
}
```

`sluice` is a version `<x.y.z>`, read as the tag `v<x.y.z>`, or a fix
build's tag `sluice-<7 to 40 hex digits>`, read as it is. `0.0.0` pins
nothing. A release's install writes `<x.y.z>` to `sluice.version`
beside the binary; a fix build's writes none, so the binary gives no
version (`a-tool-reads-its-version-from-the-package-that-installed-it@a33ec83c0784`,
point 3).

`action/scripts/pin.ts <version or tag>` downloads the three archives
and writes the file. `action/scripts/check-release.ts`, the task
`action:release`, holds the file's form and refuses a `version` in
`action/package.json`. Each is timber-action's script of the same name
for three archives and two forms.

Main pins the fix build that ops publishes from sluice's bolt, carrying
`sluice job setup` and `--own-machine` on `job run` and `job release`,
while no sluice release has them
(`a-tools-workflows-run-its-release-or-a-stuck-releases-fix-build`,
still proposed, points 3 and 4). Until the action has a version, a
workflow names the action at a commit of main by its full hash, as that
claim's point 5 has a stopped workflow do.

- Not taken: a field of its own for a fix build. One value read two
  ways keeps the file timber-action's shape.
- Not taken: main pinning `0.0.0` until a release has `job setup`. No
  workflow could run the action, and the gate holds `0.0.0` out
  (`no-file-of-a-tree-carries-a-version`).

### 4. The run's machine picks both archives

| `RUNNER_OS` / `RUNNER_ARCH` | sluice | proto |
|---|---|---|
| `Linux` / `X64` | `sluice-x86_64-linux.tar.gz` | `proto_cli-x86_64-unknown-linux-gnu.tar.xz` |
| `Linux` / `ARM64` | `sluice-aarch64-linux.tar.gz` | `proto_cli-aarch64-unknown-linux-gnu.tar.xz` |
| `macOS` / `ARM64` | `sluice-aarch64-darwin.tar.gz` | `proto_cli-aarch64-apple-darwin.tar.xz` |

sluice's own pool runs a `macos-15` runner, so macOS on ARM64 is one of
the three. `action/setups.json` pins proto `0.63.1`, the proto that
`devenv.nix` and `.moon/toolchains.yml` pin, with these digests, the
first two timber-action's and the third `devenv.nix`'s:

- `proto_cli-x86_64-unknown-linux-gnu.tar.xz`: `f4712f107ab31403ca3454e3cefcc96433f8970dbedc3cb310624ca537a64ea0`
- `proto_cli-aarch64-unknown-linux-gnu.tar.xz`: `8809a83ebd818aeb34d9144a55c1726dd959212bc745ed9c6c0f9367a153893b`
- `proto_cli-aarch64-apple-darwin.tar.xz`: `8bfde4c862381eeb6e82d0858bb6215732cbd1e384e4eae45da8fa08095e0ffd`

Each archive is checked before `tar` sees it. proto's archive holds a
folder `proto_cli-<target>/`, so it is extracted with
`--strip-components=1`.

### 5. One folder for each run, handed from main to post by state

The main step makes `$RUNNER_TEMP/sluice-action-<random>` with mode
`0700`:

```
bin/sluice, bin/wt-submit, bin/sluice.version (a release alone)
proto/                PROTO_HOME: bin/proto, bin/proto-shim, shims/, tools/
clone/                the repository, sluice's working folder
out/                  sluice job run --out, the report
checkout              sluice job run --checkout
```

It saves the folder, the artifact's name, whether it passed
`--own-machine` and whether it installed proto to `$GITHUB_STATE`. The
post step reads them back from `STATE_*`, releases with the variables the
run had, keeps the report and removes the folder. It runs
nothing where the state names no folder, or no installed sluice. The
sign action keeps `bin/`, `clone/`, one `report-<n>/` and `sign-<n>/`
for each run it signs, and removes its folder in its main step's
`finally` and again in its post step.

The setup reaches the job by `$GITHUB_ENV` (`PROTO_HOME`) and
`$GITHUB_PATH` (`proto/shims`, then `proto/bin`), written only after
proto's digest is checked
(`a-pool-names-the-setup-of-its-machines@51b44af9a58d`, sluice's design
decision 4). sluice's folder goes on no later step's `PATH`. RUNNER_TEMP
is emptied between jobs, and the post step removes the folder, so nothing
outlives the job. No step saves an Actions cache.

- Not taken: proto's home under `~/.proto`. A self-hosted runner keeps
  it for the next job, and that is a cache a later run restores.

### 6. The action's own clone, authorized as actions/checkout leaves one

The job runs no step before the action's, so the action clones.
`git init clone`, then the action writes `origin` and
`http.<server>/.extraheader` (`AUTHORIZATION: basic <x-access-token:token>`)
into `clone/.git/config` itself, mode `0600`, so the token reaches git by
its configuration, never by an argument. It fetches the one commit at
depth 1 with no tags, and checks it out detached:

| Event | Commit |
|---|---|
| checks, `workflow_dispatch` | `$GITHUB_SHA` |
| checks, `pull_request` | `pull_request.head.sha` |
| sign, `workflow_dispatch` | `$GITHUB_SHA` |
| sign, `workflow_run` | `$GITHUB_SHA`, then `workflow_run.head_sha` fetched at depth 1 |

sluice fetches whatever else it reads from `origin` itself. The token is
masked before anything is printed.

### 7. The event and the inputs

| Action | Event | Read |
|---|---|---|
| checks | `workflow_dispatch` | inputs `claim`, `branch`; the input `system` refused |
| checks | `pull_request` | `pull_request.head.sha`, `pull_request.base.ref`; the input `system` required |
| sign | `workflow_dispatch` | inputs `claim`, `branch` |
| sign | `workflow_run` | `workflow_run.id`, `workflow_run.head_sha`, `workflow_run.pull_requests[0].base.ref` |

An empty value counts as not named, as timber-action reads a dispatch.
Every other event is refused. A `workflow_run` with no pull request
signs nothing and passes: GitHub names no pull request for a run from a
fork. The checks action reads, in this order, the event, its inputs,
the two pins and the runner's machine; the sign action the event, the
identity token request, its input, the pin and the machine.

### 8. What each program sees

Every program runs with the runner's variables less `INPUT_*`,
`STATE_*`, `ACTIONS_RUNTIME_TOKEN`, `ACTIONS_RUNTIME_URL`,
`ACTIONS_RESULTS_URL`, `ACTIONS_CACHE_URL`, `ACTIONS_CACHE_SERVICE_V2`,
`ACTIONS_ID_TOKEN_REQUEST_URL` and `ACTIONS_ID_TOKEN_REQUEST_TOKEN`.
`sluice job run` and `sluice job release` add `PROTO_HOME` and proto's
folders before `PATH` where the setup is installed, and every `sluice`
command has `bin/` first on its `PATH`.

The runner hands the runtime token to an action's process and to no
`run:` step. A check that held it could save an Actions cache entry that
a later run restores, or an artifact of the run, so the checks never
hold it.

### 9. The report and the signed result as artifacts

The post step zips `out/`, deflated, and keeps it through the runner's
results service, the one that `actions/upload-artifact` uses for its
version 4 artifacts:

1. The workflow run's and job's ids from the runtime token's `scp`
   claim, `Actions.Results:<run>:<job>`.
2. `POST $ACTIONS_RESULTS_URL/twirp/github.actions.results.api.v1.ArtifactService/CreateArtifact`
   with those ids, the name and `version: 4`, answering a signed upload
   address.
3. `PUT` the zip there, as a block blob.
4. `FinalizeArtifact` with its size and `sha256:<hex>`.

The sign action finds an artifact by
`GET /repos/{owner}/{repo}/actions/runs/{run}/artifacts?name=<name>`,
with the input `token` (`actions: read`), downloads its zip from the
address that `.../artifacts/{id}/zip` redirects to, sending no
`Authorization` to the redirect's host, and unzips it with
`node:zlib`, refusing an entry whose path is absolute or climbs out with
`..`. It finds a head's reports by listing the triggering run's
artifacts and taking each `sluice-run-<system>`.

| Artifact | Kept by | Holds |
|---|---|---|
| `sluice-run` | checks, a dispatch | `out/` as `sluice job run` and `job release` left it |
| `sluice-run-<system>` | checks, a pull request | the same |
| `sluice-signed` | sign, a dispatch | `bundle.json` |
| `sluice-signed-<system>` | sign, a head's run on `<system>` | `bundle.json` |

The leading host reads `sluice-signed` from the dispatch's workflow run,
and a head's `sluice-signed-<system>` from the `sluice` run that the
`sluice-pr` run triggered
(`the-leading-host-records-a-pools-signed-result@46f640ae22ba`). This
change proposes the four names to Boom, binding sluice-action and
sluice, so that sluice's read is built against them.

- Not taken: GitHub's attestations API for the signed result. The
  decision leaves the result on the workflow run, and sluice's hosts
  verify the bundle from its bytes alone. The sign job's `attestations:
  write`, which sluice's template grants, goes unused.
- Not taken: a job's outputs for the report. They hold 1 MB, and a
  `sluice-pr` run's reports reach the sign job across workflow runs.

### 10. The keyless signature, on node:crypto

For each `sign-<n>/` with subjects, as `actions/attest` signs:

1. The statement: `{"_type": "https://in-toto.io/Statement/v1",
   "subject": [{"name", "digest": {"sha256"}}], "predicateType",
   "predicate"}`, its subjects read from `subjects`' lines `<hex>
   <name>`.
2. An ECDSA P-256 key, made in memory with `node:crypto` for this one
   statement and never written.
3. The identity token: `GET $ACTIONS_ID_TOKEN_REQUEST_URL&audience=sigstore`
   with `ACTIONS_ID_TOKEN_REQUEST_TOKEN`, masked.
4. The certificate: `POST <fulcio>/api/v2/signingCert` with the token,
   the public key's PEM and the signature of the token's `sub` as the
   proof of possession.
5. The envelope: the signature of DSSE's pre-authentication encoding of
   `application/vnd.in-toto+json` and the statement.
6. Public repository: a `dsse` entry `0.0.1` at
   `https://rekor.sigstore.dev/api/v1/log/entries`, its answer kept as
   the bundle's `tlogEntries`, with its inclusion promise and proof.
   Any other: `POST https://timestamp.githubapp.com/api/v1/timestamp`
   with the SHA-256 of the envelope's signature, its DER reply kept as
   the bundle's `rfc3161Timestamps`.
7. The bundle: `application/vnd.dev.sigstore.bundle.v0.3+json`, the leaf
   certificate's DER, the verification data, and the envelope.

| The event's `repository.visibility` | Fulcio | Witness |
|---|---|---|
| `public` | `https://fulcio.sigstore.dev` | Rekor's log |
| `private`, `internal` | `https://fulcio.githubapp.com` | GitHub's timestamp authority |

The pure parts (the statement, the encoding, the requests and the
bundle's form) are unit-tested against fixed answers, and the signature
checked with the public key. A bundle that sluice verifies is proved by
the first live run.

### 11. Tooling: one moon project, `action`

As timber-action's decision 10: `.prototools` pins `node = "24.24.0"`,
`.moon/toolchains.yml` declares Node from it and no JavaScript
toolchain, and devenv pins Biome `2.5.13` and actionlint `1.7.12`,
asserted as statix is. `.moon/workspace.yml` lists `action: 'action'`.

| Task | Runs | Tags |
|---|---|---|
| `install` | `npm ci`, never cached | none |
| `lint` | `biome lint .` | `check-fast`, `check-static` |
| `typecheck` | `tsc --noEmit`, after `install` | `check-fast`, `check-static` |
| `release` | `node scripts/check-release.ts` | `check-fast`, `check-static` |
| `test` | `node --test` over the unit tests, after `install` | `check-fast` |
| `test-seam` | `node --test` over the seam suite, after `install` | `check-fast` |

treefmt adds Biome's formatter for `*.ts` and `*.json`, and excludes
`action/package-lock.json`, the snapshots and `action/src/cases/**`,
each with its reason. `.gitignore` and the root's `format` inputs leave
out `node_modules/`. actionlint checks the README's workflows by hand;
the tree holds no workflow until the change that names its versions.

### 12. The listing: Sluice Checks and Sluice Sign, git-merge in blue

```yaml
name: Sluice Checks
description: Run a sluice pool's claimed run, or a pull request's head, on GitHub's runner, and release its checkout.
author: boomdrivedev
branding:
  icon: git-merge
  color: blue
```

`sign/action.yml` is `Sluice Sign`: "Sign a sluice pool's runs with the
workflow's own identity, running none of their code." The names name the
tool and its act in sluice's terms (`names-use-the-domains-terms`). On
2026-12-16 the GitHub account `sluice-run` existed, so `Sluice Run`
would be refused, and no account or listed action held `sluice-checks`.
`git-merge` is what sluice gates, and blue its water. A unit test holds
both files' names, one-line descriptions and branding to GitHub's sets.
The name and branding are public for good once listed, so they are
proposed to Boom for the person's yes before the first listing.

- Not taken: `Sluice`. A GitHub user holds `sluice`.

### 13. Boom

Three decisions are proposed, each by `boom:proposing-claims`:

- `sluices-action-is-a-github-marketplace-action`, binding
  sluice-action: decision 12 and the README's whole workflows.
- `a-pools-sign-job-leaves-each-signed-result-on-its-workflow-run`,
  binding sluice-action and sluice: decision 9's four artifacts and
  decision 10's instance by visibility.
- `a-family-tools-action-is-typescript-on-node-with-no-build-and-no-dependency`,
  binding timber-action and sluice-action: decisions 1 and 2, the
  protocols written on `node:` modules.

## Risks / Trade-offs

- [The results service and the artifact API are GitHub's, and only
  `@actions/artifact` documents them] → The calls are four, behind
  `System`, and a seam test serves them on `127.0.0.1`. A change of
  GitHub's fails the post step naming the call and its answer.
- [A Sigstore signature written without sigstore's libraries could
  produce a bundle that sluice does not verify] → The bundle's form
  follows `actions/attest`'s. sluice counts an unverified bundle as
  missing, never as a pass, so a wrong bundle holds a run and lands
  nothing.
- [A `sluice-pr` run from a fork has no pull request on its
  `workflow_run`, so its head is not signed] → As sluice's template's
  `sign-head` job read it before. The sign action says so, and the
  head's runs on the pool count for nothing.
- [The fix build is a commit that main has not landed] → Its digests
  are pinned, and a later commit moves the pin to sluice's next release
  once one has `sluice job setup`.
- [Node 24's type stripping prints a warning on some 24.x releases] →
  It reaches the log alone, as in timber-action.

## Migration Plan

No workflow runs the action yet. Once this lands, sluice's own
workflows (bolt `sluices-own-workflows-run-by-its-action-without-nix`)
name the action at main's commit by its full hash until the action has a
version. To roll back, a workflow names an earlier commit.
