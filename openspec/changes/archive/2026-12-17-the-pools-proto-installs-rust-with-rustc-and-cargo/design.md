# Design

## Context

proto's Rust plugin is bundled with proto: each proto release names the
plugin's version in `crates/core/src/config.rs`. proto 0.63.1 and 0.63.2
bundle rust_tool 0.13.12, 0.64.0 and 0.64.1 bundle 0.14.0, and 0.64.2 and
0.65.0 bundle 0.14.1. rust_tool 0.14.1's changelog, and proto 0.64.2's
release notes under Tools, Rust, name the fix in the same words: "Fixed a
toolchain without `rustc` and `cargo` counting as installed. In a folder
with a `rust-toolchain.toml`, `rustup toolchain list` filled the folder
that proto creates with only that file's components and targets."

On deneb, in a tree that pins rust 1.99.1 and whose `rust-toolchain.toml`
lists only clippy and rustfmt, with no rustup installed beforehand and
with one installed with stable as GitHub's runner has it, proto 0.63.1
and 0.64.0 left `1.99.1-aarch64-apple-darwin` holding only
`cargo-clippy`, `cargo-fmt`, `clippy-driver` and `rustfmt`, and
`rustc --version` and `cargo --version` failed with rustup's "not
installed for the toolchain". proto 0.64.2 left it holding `rustc` and
`cargo`, and both answered 1.99.1.

## Goals / Non-Goals

**Goals:**

- A pool's `proto install` gives a Rust whose rustc and cargo run, from a
  tree whose `rust-toolchain.toml` lists only components.
- A check in the repository shows it, against the pinned release.

**Non-Goals:**

- Any change to sluice's pin, or to the default for a pool that names no
  setup.
- A move of the proto in this repository's shell.

## Decisions

1. **proto 0.64.2.** It is the oldest release whose Rust plugin is
   rust_tool 0.14.1, the first with the fix, and of those releases it has
   been out longest, since 2026-12-02. Not taken: 0.64.0 and 0.64.1,
   whose rust_tool 0.14.0 still leaves no rustc and no cargo; 0.65.0,
   newer by nine days, with breaking changes to trust and to `http://`
   downloads that this fix does not need.
2. **The digests are the release's own.** Each is the line of the
   release's `sha256.sum` for its archive, equal to the archive's own
   `.sha256` file and to GitHub's digest of the asset, and each was
   checked against the downloaded archive. `action:live-rust` checks them
   again on each run.
3. **The check runs the action's own install.** `action:live-rust`
   downloads each pinned archive and checks its SHA-256 against the pin,
   installs the host's archive through `installProto` as the checks
   action does, and runs `proto install --config-mode upwards` as
   sluice's equipping does. It runs in a HOME, PROTO_HOME, RUSTUP_HOME and
   CARGO_HOME of its own, with only `/usr/bin` and `/bin` of the host on
   PATH, and it fails where either holds rustc, cargo or rustup. It
   passes only where the toolchain's folder holds rustc and cargo, and
   `rustc --version` and `cargo --version` name 1.99.1 in the tree.
4. **rustup's homes are its defaults under the check's HOME.** GitHub's
   runner sets neither RUSTUP_HOME nor CARGO_HOME. rust_tool 0.13.12 makes
   its folder under `$HOME/.rustup/toolchains` whatever RUSTUP_HOME
   names, so with rustup's homes outside HOME the fault does not show:
   run that way, the check passed on proto 0.63.1. With them under HOME,
   it fails on 0.63.1, naming the toolchain with no rustc, and passes on
   0.64.2.
5. **`check-live` is the live tier.** The check reaches a real outside
   service, the layer that
   `logic-is-tested-as-units-and-few-tests-run-the-binary@85a7e3da7f26`
   calls smoke, and that boomdrive-cloud and flume tag `check-live`, the
   checks that read the network, run by hand. No gate of this repository
   requires the tag, so the check runs only where it is run
   (`a-check-runs-at-the-gates-that-require-it@1ceae0728232`). Its moon
   task is never cached and never run in CI, since what it reads is not
   among its inputs. Not taken: `check-fast`, whose checks read no
   network.
6. **No claim is proposed.** The pin and its check guide no other work
   (`boom-holds-an-invariant-or-a-decision-only-where-it-guides-other-work@4d6946a8e551`).

## Risks / Trade-offs

- proto 0.64.0, 0.64.1 and 0.64.2 list no breaking change. A pool's run
  uses proto only through `proto install` and its shims, which the live
  check runs.
- The check proves the macOS archive on deneb. The Linux archives are
  checked by digest alone until the check runs on a Linux host, or the
  pools' next runs install timber's Rust with them.
