## MODIFIED Requirements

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

## ADDED Requirements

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
