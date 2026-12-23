# pool-setup Specification

## Purpose
The setup that a claimed run's pool names for its machines: how the checks action reads each setup, with its release and digests, from sluice's answer, how it installs a chain of them in order and checks each by its digest, and how the chain reaches every later step of the job. Nix comes only where the pool names it, and no cache of a setup is saved.

## Requirements

### Requirement: The checks action reads the pool's setup from sluice

Before the run, the checks action SHALL run `sluice job setup --branch
<branch> --json`, with `--claim <claim>` for a dispatch, in its clone,
and install each setup that its answer names in their order
(`a-pool-names-the-setup-of-its-machines@eaac37f12b0f`). It SHALL read no
policy file itself.

#### Scenario: A claimed run's pool that names proto

- **WHEN** the dispatch names the claim `pool/github/4` and the branch `main`, and `sluice job setup --claim pool/github/4 --branch main --json` answers the pool `github` with the setup `proto`, its release and its archives
- **THEN** the action installs proto before `sluice job run` starts

#### Scenario: A pull request's head

- **WHEN** the event is a pull request onto `main`, and `sluice job setup --branch main --json` answers the pool `github` with the setup `proto`
- **THEN** the action installs proto before `sluice job run --head` starts

### Requirement: A setup that sluice cannot name fails the step

Where `sluice job setup` exits other than 0, or prints no answer of its
form, the action SHALL fail the step naming the command, its exit code
and its standard error. It SHALL install no setup and run no `sluice job
run`.

#### Scenario: A claim of a pool the policy does not name

- **WHEN** `sluice job setup --claim pool/other/4 --branch main --json` exits 1, saying that `main`'s policy names no pool `other` on GitHub
- **THEN** the step fails naming `sluice job setup`, 1 and those words, and no checks run

#### Scenario: A tree that names a version sluice does not hold

- **WHEN** `sluice job setup` exits 1, saying that `.prototools` names proto `0.63.1` and that sluice holds proto `0.64.2`
- **THEN** the step fails naming those words, nothing is downloaded for a setup, and no checks run

#### Scenario: An answer that holds no digest

- **WHEN** `sluice job setup` exits 0, and an archive of its answer has no `sha256` of 64 lowercase hexadecimal digits
- **THEN** the step fails naming `sluice job setup` and what is wrong, nothing is downloaded for a setup, and no checks run

### Requirement: The setup reaches every later step of the job

Once every setup of the pool is installed and checked, the action SHALL
add each one's folders before the job's `PATH`, a later setup's before an
earlier one's. Where the chain names proto, it SHALL set `PROTO_HOME` to
the run's proto home. So `sluice job run`, `sluice job release` and each
later step run with the chain. It SHALL change neither before the last
check.

#### Scenario: A repository's own step after the checks

- **WHEN** the pool names proto, the checkout's `.prototools` pins moon, and a step after the checks action runs `moon --version` in `$SLUICE_CHECKOUT`
- **THEN** it finds `moon` through the run's proto home, as `PROTO_HOME` and `PATH` name it

#### Scenario: A proto archive that failed its check

- **WHEN** the proto archive's digest differs from the answer's
- **THEN** the job's `PATH` and `PROTO_HOME` are as they were before the step

#### Scenario: A second setup that failed its check

- **WHEN** the pool names `["nix", "proto"]`, Nix is installed, and proto's archive has another digest than the answer's
- **THEN** the job's `PATH` is as it was before the step

#### Scenario: The release after a chain

- **WHEN** the main step installed `["devenv", "proto"]`
- **THEN** the post step's `sluice job release` finds the same `devenv` and `nix`, and has the same `PROTO_HOME`, as `sluice job run` had

### Requirement: The action runs no proto install of its own

The action SHALL run no `proto install`, `proto setup` or other proto
command, and modify no shell profile of the runner's user. sluice's
equipping of the checkout installs `.prototools`' pins with the run's
`PROTO_HOME`.

#### Scenario: A checkout that pins tools

- **WHEN** the pool names proto and the checkout's `.prototools` pins moon and rust
- **THEN** the action runs no `proto` command, and `sluice job run` runs with the run's `PROTO_HOME` and proto's folders on its `PATH`

### Requirement: Each setup is installed from sluice's answer

The action SHALL install each release that `sluice job setup`'s answer
gives for a setup, from the archive that the answer names for the
runner's system, checked by the answer's SHA-256. It SHALL keep no
setup's version, address or digest in its own tree
(`a-pool-names-the-setup-of-its-machines@eaac37f12b0f`,
`a-tools-action-reads-the-policy-from-the-tool@0039219a7b0e`).

#### Scenario: A pool that names proto on Linux on X64

- **WHEN** the answer's `proto` installs proto `0.64.2`, whose archive for `linux` on `x86_64` is `https://github.com/moonrepo/proto/releases/download/v0.64.2/proto_cli-x86_64-unknown-linux-gnu.tar.xz`, and the runner is Linux on X64
- **THEN** the action downloads that address and no other setup's, and extracts proto only once its digest is the answer's

#### Scenario: sluice's setup crate takes a new proto

- **WHEN** a later sluice answers another version of proto with its archives and digests
- **THEN** the action installs that version with no change of its own but its pin of sluice

### Requirement: A digest that differs fails the step

Where a setup's archive has a SHA-256 other than the answer's, the action
SHALL fail the step naming the archive and both digests, extract and run
nothing of it, and run no `sluice job run`. A download that fails SHALL
fail the step naming the address and the answer it got.

#### Scenario: An archive replaced after sluice's release

- **WHEN** the downloaded `nix-2.36.0-x86_64-linux.tar.xz` has a digest other than the answer's
- **THEN** the step fails naming that archive and both digests, nothing is extracted, and no checks run

#### Scenario: An address that answers 404

- **WHEN** the release answers proto's archive with 404
- **THEN** the step fails naming the address and 404, and no checks run

### Requirement: Nix is installed only where the pool names it

The action SHALL install Nix only where the answer installs `nix`, for a
pool that names `nix` or `devenv`, on Linux on X64 or ARM64
(`a-github-hosted-job-gets-nix-only-from-a-setup-its-policy-names@bfd2b9fe70dd`).
It SHALL install it for the runner's user, from the release's own files,
add no channel and change no shell profile.

#### Scenario: A pool that names nix on linux-arm64

- **WHEN** the answer's `nix` installs Nix `2.36.0`, and the runner is Linux on ARM64
- **THEN** the action installs it from `nix-2.36.0-aarch64-linux.tar.xz` once its digest is the answer's, and `nix --version` in the run answers `2.36.0`

#### Scenario: A checkout that holds devenv.nix

- **WHEN** the checkout holds `devenv.nix`, and the pool names proto alone
- **THEN** no `nix` or `devenv` runs or is downloaded

#### Scenario: A runner that already holds Nix

- **WHEN** the pool names `nix`, and `/nix` exists on the runner before the step
- **THEN** the step fails naming `/nix` before it downloads any setup, that `/nix` is left as it was, and no checks run

### Requirement: A store path is installed by its signature and digest

Where the answer gives a release as a store path, the action SHALL take
it from `cache.nixos.org` with the Nix that the chain installed, only
where that cache's key signed it, whatever the runner's own Nix settings
say. It SHALL then compare the SHA-256 of the path's NAR with the
answer's, as for an archive.

#### Scenario: A pool that names devenv

- **WHEN** the answer's `devenv` installs Nix `2.36.0` and devenv `2.4.0` at `/nix/store/ipsch3mipk0f177354gsnw59lrn40fhp-devenv-2.4.0` for `linux` on `aarch64`, and the runner is Linux on ARM64
- **THEN** the action installs Nix first, takes that store path from `cache.nixos.org`, and `devenv` is on the run's `PATH`

#### Scenario: A path that the cache's key did not sign

- **WHEN** Nix refuses the store path because no trusted key signed it
- **THEN** the step fails naming the store path and Nix's words, and no checks run

#### Scenario: A path whose NAR is not the answer's

- **WHEN** the store path's NAR has a SHA-256 other than the answer's
- **THEN** the step fails naming the store path and both digests, no `devenv` runs, and no checks run

### Requirement: A chain is installed in order, each inside the ones before it

The action SHALL install the answer's setups in their order, and run each
install's programs with the environment that the earlier setups made. A
setup that the answer says an earlier one gives SHALL be installed again
by nothing. The action SHALL run no setup's entering command: `sluice job
run` enters the chain.

#### Scenario: devenv and then proto

- **WHEN** the pool names `["devenv", "proto"]`, and the answer says that `devenv` gives `proto`
- **THEN** the action installs Nix and then devenv with that Nix, downloads no proto, sets the run's `PROTO_HOME`, and runs no `devenv print-dev-env` itself

#### Scenario: nix and then proto

- **WHEN** the pool names `["nix", "proto"]`
- **THEN** the action installs Nix and then proto, and proto's folders come before Nix's on the `PATH` of `sluice job run`

### Requirement: A setup the action cannot install is refused first

Where the answer installs an archive of a setup other than `proto` or
`nix`, names no archive for the runner's system, or installs `nix` or a
store path on a runner other than Linux, the action SHALL fail the step
naming the setup and the runner's system. It SHALL do so before it
downloads any setup, and run no `sluice job run`.

#### Scenario: A setup of a later sluice

- **WHEN** the answer names `proto` and then `mise`, which installs an archive
- **THEN** the step fails naming `mise`, nothing is downloaded for either setup, and no checks run

#### Scenario: A pool that names devenv on macOS

- **WHEN** the pool names `devenv`, and the runner is macOS on ARM64
- **THEN** the step fails naming `nix` and macOS, nothing is downloaded for a setup, and no checks run

### Requirement: A pool that names no setup gets none

Where the answer names no setup, `"setup":[]`, the action SHALL install
no setup, say so in the step's log, and run `sluice job run` in the job's
own environment
(`a-pool-names-the-setup-of-its-machines@eaac37f12b0f`, point 4).

#### Scenario: A claimed run's pool that names no setup

- **WHEN** `sluice job setup --claim pool/github/4 --branch main --json` prints `{"pool":"github","setup":[]}`
- **THEN** the log says that the pool names no setup, nothing is downloaded for a setup, and `sluice job run` runs with the job's `PATH` behind the run's own sluice and the job's own `PROTO_HOME`, or none

### Requirement: The action keeps no cache of a setup

The action SHALL save nothing of a setup that a later run restores: no
Actions cache and no tool cache. Every setup SHALL go with the job, as
its post step removes it
(`a-pools-runner-holds-the-sandbox-as-the-runs-own-machine@72b99086817a`,
point 4).

#### Scenario: The next job on the runner

- **WHEN** a job of the checks action ends, whatever its run came to
- **THEN** its proto home, its Nix and every tool installed into them no longer exist, and no Actions cache entry was saved

### Requirement: The answered proto installs a Rust with rustc and cargo

The sluice that `action/release.json` pins SHALL answer a proto release
whose Rust plugin installs rustc and cargo where the tree's
`rust-toolchain.toml` lists only components: proto 0.64.2 or later, whose
plugin is rust_tool 0.14.1 or later.

#### Scenario: A tree whose rust-toolchain.toml lists only clippy and rustfmt

- **WHEN** a pool's run installs proto `0.64.2` from the answer, and sluice's equipping runs `proto install --config-mode upwards` in a tree whose `.prototools` pins rust `1.99.1` and whose `rust-toolchain.toml` names the channel `1.99.1`, the components `clippy` and `rustfmt` and the profile `minimal`
- **THEN** `rustc --version` answers `rustc 1.99.1` and `cargo --version` answers `cargo 1.99.1` in that tree

### Requirement: A live check proves the answered proto's Rust

The task `action:live-rust`, tagged `check-live`, SHALL ask the pinned
sluice for the setup `proto`, install the host's archive as the checks
action does, and run `proto install --config-mode upwards` in such a
tree, in a `HOME`, `PROTO_HOME`, `RUSTUP_HOME` and `CARGO_HOME` of its own
with no Rust of the host on `PATH`. It reads the network, so no gate
SHALL require it.

#### Scenario: The proto of the pinned sluice

- **WHEN** `action:live-rust` runs on a macOS ARM64 host, and the pinned sluice answers proto `0.64.2`
- **THEN** the archive's digest is the answer's, the toolchain `1.99.1-aarch64-apple-darwin` holds `rustc` and `cargo`, both answer `1.99.1`, and the check passes

#### Scenario: A proto whose Rust plugin installs no rustc

- **WHEN** `proto install` leaves the toolchain `1.99.1-<host>` with no `rustc`
- **THEN** the check fails, naming proto's version and that toolchain

### Requirement: A live check proves devenv on Linux

The task `action:live-devenv`, tagged `check-live`, SHALL ask the pinned
sluice for the setup `["devenv", "proto"]`, install it as the checks
action does on Linux on X64 and on ARM64, and enter a tree's `devenv.nix`
by the answer's entering command. On a host that is not such a runner it
SHALL do so in a container. It reads the network, so no gate SHALL
require it.

#### Scenario: A tree whose devenv.nix gives a program

- **WHEN** `action:live-devenv` runs, and the tree's `devenv.nix` gives `hello`
- **THEN** on each of the two systems, `devenv print-dev-env` exits 0, `hello` runs in the environment that it prints, and once the install is removed `/nix` no longer exists

### Requirement: A setup that fails is handed over as a run that could not start

Where `sluice job setup` fails, or a setup of its answer cannot be
installed, the action SHALL write two files into the run's `--out`
folder: `why`, which holds `could not start: ` and the words that the
step fails with, and `step`, which holds `setup`. The step SHALL still
fail with those words
(`a-run-whose-gate-never-started-blames-no-one@37faf01a03a0`).

#### Scenario: sluice job setup fails

- **WHEN** a dispatch's `sluice job setup` exits 1, saying "main's policy names no pool other on GitHub"
- **THEN** `why` holds "could not start: sluice job setup exited 1: main's policy names no pool other on GitHub", `step` holds "setup", and the step fails with the same words

#### Scenario: An archive with another digest

- **WHEN** the downloaded proto archive has a SHA-256 other than the answer's
- **THEN** `why` holds "could not start: " and the words that name the archive and both digests, `step` holds "setup", and no checks run

#### Scenario: A setup refused before its download

- **WHEN** the answer names `mise`, which the action cannot install
- **THEN** `why` holds "could not start: " and the words that name `mise`, and `step` holds "setup"

#### Scenario: An install that stops on an error of the runner

- **WHEN** a file of a setup cannot be written, since the runner's disk is full
- **THEN** `why` holds "could not start: " and the error's words, `step` holds "setup", and the step fails

#### Scenario: The artifact of a failed setup

- **WHEN** a dispatch's setup failed, and the post step ends
- **THEN** the workflow run holds the artifact `sluice-run`, whose files are `step` and `why`

### Requirement: Only a failed setup is handed over by the action

The action SHALL write neither `why` nor `step` for a failure before it
runs `sluice job setup`, nor once it has started `sluice job run`, whose
folder holds what sluice wrote. A job that leaves no `why` SHALL stay one
that sluice reads as lost
(`a-pools-job-start-is-its-claim-and-a-lost-job-lapses@2c6ae21c12a2`).

#### Scenario: A clone that fails

- **WHEN** the action installed sluice, and `git fetch` of the run's commit exits 128
- **THEN** the step fails with git's words, the `--out` folder holds no file, and the post step keeps no artifact

#### Scenario: sluice job run says why itself

- **WHEN** the setup is installed, and `sluice job run` exits 3 after it wrote `why`
- **THEN** `why` is as `sluice job run` wrote it, and the action writes no `step`
