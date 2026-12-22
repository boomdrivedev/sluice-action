# Proposal

## Why

The action keeps its own list of setups, `action/setups.json`, beside
sluice's setup crate, and knows proto alone. So no pool can name `nix` or
`devenv`, and two wait on it: boomdrive-cloud's archive pool, which needs
`["devenv", "proto"]` because `.prototools` cannot pin wasm-bindgen and
wasm-opt, and boomdrive's `set:boot` on linux-arm64. The sluice that the
action pins, `sluice-aa6d00d`, already answers each setup with its
release, archives and digests. The action reads only names there, so it
refuses that answer for every pool that names a setup.

## What Changes

- The action installs each setup that `sluice job setup` answers, from
  the release, archives and SHA-256 in that answer, which sluice's setup
  crate holds (`a-pool-names-the-setup-of-its-machines@eaac37f12b0f`).
- `action/setups.json` goes. The action keeps no list of a setup's
  release or digests, and reads no version itself
  (`a-tools-action-reads-the-policy-from-the-tool@0039219a7b0e`).
- It installs proto, nix and devenv on Linux on X64 and on ARM64: nix
  from its release by its digest, and devenv from the store path in the
  answer, checked by the substituter's signature and its digest. The test
  that refuses a pool naming devenv goes. On macOS it installs proto, as
  today, and refuses nix and devenv.
- It installs a chain in order, each setup inside the environment of the
  ones before it. A setup that an earlier one gives is not installed.
- A digest that differs fails the step, naming the archive and both
  digests, and no check runs.
- **BREAKING**: a pool that names no setup gets none, and its checks run
  in the job's own environment. The proto that the action installed for
  such a pool goes.
- Nix comes only from a setup that the pool names
  (`a-github-hosted-job-gets-nix-only-from-a-setup-its-policy-names@bfd2b9fe70dd`),
  and goes with the job. The action still saves no cache that a later run
  restores.

Out of scope, each a later sluice-action change:

- **The team's own container image.** It waits until sluice answers a
  pool's image and runs the checks inside it.
- **The repository's plugins.** They wait until sluice answers each
  plugin, its version, the version the account trusts and its archive's
  digest.

Also out of scope: nix and devenv on macOS, which no pool waits on.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `pool-setup`: the setups, their releases and their digests come from
  sluice's answer; nix and devenv are installed where the pool names
  them; a pool that names none gets none; the action's own pins go.
- `claimed-run`: the refusals before the first act read one pin,
  sluice's.
- `checkout-release`: the post step also removes the Nix that the run
  installed.

## Impact

- **Code:** `action/src/setup.ts`, `sluice.ts`, `machine.ts`,
  `variables.ts`, `folder.ts`, `checks-run.ts`, `checks-post.ts` and their
  tests. `action/setups.json`, `action/src/setups.ts`, its test, its
  snapshot and its cases go.
- **Live checks:** `action:live-rust` takes proto from sluice's answer.
  `action:live-devenv` is new.
- **Words:** `README.md`, `action/moon.yml`, `.moon/workspace.yml` and
  pool-setup's Purpose.
- **Network:** a pool that names nix or devenv reaches
  `releases.nixos.org`, and devenv `cache.nixos.org`.
- **Pools that name no setup:** boomdrive's and crew's name none today
  and get proto from the default. Each names `setup = "proto"` or a chain
  before it takes the version of the action that holds this change.
- **Pools that name `proto`:** no policy changes.
