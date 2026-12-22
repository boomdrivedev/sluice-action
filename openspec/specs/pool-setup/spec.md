# pool-setup Specification

## Purpose
The setup that a claimed run's pool names for its machines: how the checks action reads each setup, with its release and digests, from sluice's answer, how it installs a chain of them in order and checks each by its digest, and how the chain reaches every later step of the job. Nix comes only where the pool names it, and no cache of a setup is saved.

## Requirements

### Requirement: The checks action reads the pool's setup from sluice

Before the run, the checks action SHALL run `sluice job setup --branch
<branch> --json`, with `--claim <claim>` for a dispatch, in its clone,
and install each setup that its answer names in their order
(`a-pool-names-the-setup-of-its-machines@0f8ba9b0548e`). Where the
answer names no setup, it SHALL install proto, as "A pool that names no
setup runs under proto" says. It SHALL read no policy file itself.

#### Scenario: A claimed run's pool that names proto

- **WHEN** the dispatch names the claim `pool/github/4` and the branch `main`, and `sluice job setup --claim pool/github/4 --branch main --json` prints `{"pool":"github","setup":["proto"]}`
- **THEN** the action installs proto before `sluice job run` starts

#### Scenario: A pull request's head

- **WHEN** the event is a pull request onto `main`, and `sluice job setup --branch main --json` prints `{"pool":"github","setup":["proto"]}`
- **THEN** the action installs proto before `sluice job run --head` starts

### Requirement: A setup that sluice cannot name fails the step

Where `sluice job setup` exits other than 0, or prints no answer of that
form, the action SHALL fail the step naming the command, its exit code
and its standard error. It SHALL install no setup and run no `sluice job
run`.

#### Scenario: A claim of a pool the policy does not name

- **WHEN** `sluice job setup --claim pool/other/4 --branch main --json` exits 1, saying that `main`'s policy names no pool `other` on GitHub
- **THEN** the step fails naming `sluice job setup`, 1 and those words, and no checks run

### Requirement: A setup the action does not know is refused

The action SHALL know the setup `proto` alone. Where sluice names
another setup, such as `nix` or `devenv`, the action SHALL fail the step
naming it and `proto`, before it downloads any setup, and SHALL run no
`sluice job run`
(`nix-is-installed-on-a-github-hosted-runner-only-to-build-nix-packages@0d6f717edaec`).

#### Scenario: A pool that names devenv

- **WHEN** `sluice job setup` prints `{"pool":"github","setup":["proto","devenv"]}`
- **THEN** the step fails naming `devenv` and `proto`, nothing is downloaded for a setup, and no checks run

### Requirement: proto is installed from the release the action pins

For `proto`, the action SHALL download, from `github.com/moonrepo/proto`,
the archive of the release that `action/setups.json` pins for the
runner's machine, check its SHA-256 against the pin's, and extract
`proto` and `proto-shim` into the `bin` folder of a proto home of the
run's own. A digest that differs, or a download that fails, SHALL fail
the step naming the archive and both digests or the answer.

#### Scenario: An X64 runner

- **WHEN** `action/setups.json` pins proto `0.64.2`, and the runner is Linux on X64
- **THEN** the action downloads `https://github.com/moonrepo/proto/releases/download/v0.64.2/proto_cli-x86_64-unknown-linux-gnu.tar.xz`, and extracts proto only once its digest is the pin's

#### Scenario: A macOS runner

- **WHEN** the runner is macOS on ARM64
- **THEN** the action downloads `proto_cli-aarch64-apple-darwin.tar.xz` of the pinned release

#### Scenario: An archive replaced after the pin

- **WHEN** the downloaded proto archive has a digest other than the pin's
- **THEN** the step fails naming the archive and both digests, nothing is extracted, and no checks run

### Requirement: The setup's pins name proto's release with its digests

`action/setups.json` SHALL pin proto's release by its version and the
SHA-256 of its archives for Linux on X64, Linux on ARM64 and macOS on
ARM64. A file that names any of these wrongly SHALL be refused, naming
the file and the key, before the first act.

#### Scenario: A proto version that is not a release

- **WHEN** `action/setups.json` names proto's version as `latest`
- **THEN** the step fails naming `action/setups.json` and proto's version, and nothing is downloaded, written or run

### Requirement: The setup reaches every later step of the job

Once proto is installed and its digest checked, the action SHALL set
`PROTO_HOME` to the run's proto home for the job, and add that home's
`shims` and then its `bin` before the job's `PATH`, so `sluice job run`
and each later step of the job run with the setup. It SHALL add them only
after the check.

#### Scenario: A repository's own step after the checks

- **WHEN** the pool names proto, the checkout's `.prototools` pins moon, and a step after the checks action runs `moon --version` in `$SLUICE_CHECKOUT`
- **THEN** it finds `moon` through the run's proto home, as `PROTO_HOME` and `PATH` name it

#### Scenario: A proto archive that failed its check

- **WHEN** the proto archive's digest differs from the pin's
- **THEN** the job's `PATH` and `PROTO_HOME` are as they were before the step

### Requirement: The action runs no proto install of its own

The action SHALL run no `proto install`, `proto setup` or other proto
command, and modify no shell profile of the runner's user. sluice's
equipping of the checkout installs `.prototools`' pins with the run's
`PROTO_HOME`.

#### Scenario: A checkout that pins tools

- **WHEN** the pool names proto and the checkout's `.prototools` pins moon and rust
- **THEN** the action runs no `proto` command, and `sluice job run` runs with the run's `PROTO_HOME` and proto's folders on its `PATH`

### Requirement: The action installs no Nix and keeps no cache

The action SHALL install neither Nix nor devenv, and SHALL save nothing
that a later run restores: no Actions cache, no tool cache and nothing
outside the run's own folder, which its post step removes
(`a-pools-runner-holds-the-sandbox-as-the-runs-own-machine@0ca915b0a864`,
point 4).

#### Scenario: A checkout that holds devenv.nix

- **WHEN** the checkout holds `devenv.nix` and `.prototools`, and the pool names proto
- **THEN** no `nix` or `devenv` runs or is downloaded

#### Scenario: The next job on the runner

- **WHEN** a job of the checks action ends, whatever its run came to
- **THEN** its proto home, and every tool installed into it, no longer exist, and no Actions cache entry was saved

### Requirement: A pool that names no setup runs under proto

Where `sluice job setup`'s answer names no setup, `"setup":[]`, the
checks action SHALL say so in the step's log and install proto exactly
as for a pool that names `proto`. Every refusal of the answer SHALL stay
as before. This departs from
`a-pool-names-the-setup-of-its-machines@0f8ba9b0548e`, point 4, and
`a-tool-runs-in-a-workflow-only-as-one-step-of-its-own-action@f003ba29d660`,
while deneb's sluice 0.133.0 refuses a pool's `setup` key.

#### Scenario: A claimed run's pool that names no setup

- **WHEN** `sluice job setup --claim pool/github/4 --branch main --json` prints `{"pool":"github","setup":[]}`, `action/setups.json` pins proto `0.64.2`, and the runner is Linux on X64
- **THEN** the step's log says that `sluice job setup` names no setup and that sluice-action installs proto, the action downloads `proto_cli-x86_64-unknown-linux-gnu.tar.xz` of proto `0.64.2` and extracts it only once its digest is the pin's, and `sluice job run` runs with the run's `PROTO_HOME` and proto's `shims` and `bin` on its `PATH`

#### Scenario: The release after a run under the default

- **WHEN** the pool named no setup and the main step installed proto
- **THEN** the post step's `sluice job release` runs with the run's `PROTO_HOME` and proto's folders on its `PATH`, as after a pool that names proto

#### Scenario: An archive replaced after the pin, for a pool that names no setup

- **WHEN** the pool names no setup, and the downloaded proto archive has a digest other than the pin's
- **THEN** the step fails naming the archive and both digests, nothing is extracted, and no checks run

#### Scenario: An answer sluice refuses

- **WHEN** `sluice job setup` exits 1, or prints `{"pool":"github"}` with no setup
- **THEN** the step fails as before, no proto is downloaded, and no checks run

### Requirement: The pinned proto installs a Rust with rustc and cargo

`action/setups.json` SHALL pin a proto release whose Rust plugin installs
rustc and cargo where the tree's `rust-toolchain.toml` lists only
components: proto 0.64.2 or later, whose plugin is rust_tool 0.14.1 or
later.

#### Scenario: A tree whose rust-toolchain.toml lists only clippy and rustfmt

- **WHEN** a pool's run installs proto `0.64.2` from the pin, and sluice's equipping runs `proto install --config-mode upwards` in a tree whose `.prototools` pins rust `1.99.1` and whose `rust-toolchain.toml` names the channel `1.99.1`, the components `clippy` and `rustfmt` and the profile `minimal`
- **THEN** `rustc --version` answers `rustc 1.99.1` and `cargo --version` answers `cargo 1.99.1` in that tree

### Requirement: A live check proves the pinned proto's Rust

The task `action:live-rust`, tagged `check-live`, SHALL check each pinned
archive's SHA-256 against the bytes its release serves, install the
host's archive as the checks action does, and run `proto install
--config-mode upwards` in such a tree, in a `HOME`, `PROTO_HOME`,
`RUSTUP_HOME` and `CARGO_HOME` of its own with no Rust of the host on
`PATH`. It reads the network, so no gate SHALL require it.

#### Scenario: The pin of proto 0.64.2

- **WHEN** `action:live-rust` runs on a macOS ARM64 host with proto `0.64.2` pinned
- **THEN** each archive's digest is the pin's, the toolchain `1.99.1-aarch64-apple-darwin` holds `rustc` and `cargo`, both answer `1.99.1`, and the check passes

#### Scenario: A proto whose Rust plugin installs no rustc

- **WHEN** `action:live-rust` runs with proto `0.63.1` pinned
- **THEN** the check fails, naming proto `0.63.1` and the toolchain `1.99.1-<host>` with no rustc
