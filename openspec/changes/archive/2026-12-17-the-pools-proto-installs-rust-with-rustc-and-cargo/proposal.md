# Proposal

## Why

`action/setups.json` pins proto 0.63.1. On a pool's machine, sluice's
equipping runs `proto install --config-mode upwards`. proto 0.63.1 bundles
the Rust plugin rust_tool 0.13.12. That plugin makes an empty
`~/.rustup/toolchains/1.99.1-<host>`, and rustup then fills it with only
the components that `rust-toolchain.toml` lists, clippy and rustfmt, with
no rustc and no cargo. So on timber's pool, `crates/timber/dist.sh`'s
first `cargo` failed within 0.1 s (pool/forge/73 and 74, runs
50089070585 and 50089085678 on boomdrivedev/timber, 2026-12-17).

boomdrive-design ruled on 2026-12-17 that sluice-action pins a proto
release whose Rust plugin installs rustc and cargo: 0.64 or later, whose
plugin is rust_tool 0.14.1 or later.

## What Changes

- `action/setups.json` pins proto 0.64.2, with the SHA-256 of its archive
  for Linux on X64, Linux on ARM64 and macOS on ARM64.
- A live check, `action:live-rust`, tagged `check-live`, shows that the
  pinned proto installs a Rust whose rustc and cargo run, from a tree
  whose `rust-toolchain.toml` lists only clippy and rustfmt. It reads the
  network, so it runs by hand and no gate requires it.
- `check-live` joins the repository's tags: the live tier, the checks that
  read the network, as in boomdrive-cloud and flume.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `pool-setup`: the pin is proto 0.64.2, and the pinned proto installs a
  Rust with rustc and cargo.

## Out of scope

- sluice's pin, `action/release.json`, does not change.
- The proto that a pool that names no setup gets stays the default it is.
  Its removal waits on sluice's next release, as before.
- The proto of this repository's own shell, `devenv.nix` and
  `.moon/toolchains.yml`, stays 0.63.1: it installs no Rust.

## Impact

- `action/setups.json`: proto 0.64.2 and its three digests.
- `action/scripts/live-rust.ts`, `action/moon.yml`: the live check.
- `action/src/setups.test.ts`, `action/src/setup.test.ts`,
  `action/src/checks-run.test.ts`: the tests of the new pin.
- `.moon/workspace.yml`, `CLAUDE.md`: the `check-live` tag.
