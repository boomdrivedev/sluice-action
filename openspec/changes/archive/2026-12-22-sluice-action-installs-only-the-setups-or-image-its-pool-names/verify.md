# Verification

The work at `4af9afa` holds against the change. Nothing is left for the
apply stage.

## Checks

`sluice exec bolt/sluice-action-installs-the-setups-its-pool-names`, run
once on `4af9afa` against `fa497be`, exited 0: "passed: 6 tasks". They are
`root:format`, `root:lint`, `root:lint-actions`, `action:lint`,
`action:release` and `action:typecheck`.

These checks run no test. This stage ran neither the unit tests nor the
live checks: the findings below come from reading the code and its tests,
and from the output that the apply stage's live runs left in moon's cache.

## OpenSpec

- `openspec instructions apply --json`: `all_done`, all 15 tasks done.
- `openspec validate --strict`: the change is valid.

## pool-setup

| Requirement | Met by |
|---|---|
| The checks action reads the pool's setup from sluice | `checks-run.ts` runs `sluice job setup` in the clone, with `--claim` for a dispatch alone, and installs before `sluice job run`. |
| A setup that sluice cannot name fails the step | `readSetupAnswer` in `sluice.ts`. Tests cover an exit of 1, a version sluice does not hold and a missing digest, each with no setup downloaded and no run. |
| The setup reaches every later step of the job | `giveJob` in `setup.ts` writes only after the last check. Tests cover a failed second setup, and the post step's `PATH` and `PROTO_HOME` after a chain. |
| Each setup is installed from sluice's answer | `planSetups` picks the archive by the runner's system. `action/setups.json` and its reader are gone, and no version, address or digest of a setup is in the action's code outside its tests. |
| A digest that differs fails the step | `fetchArchive` compares before it writes or extracts. Tests cover proto, Nix and a 404. |
| Nix is installed only where the pool names it | `installNix` runs the release's installer with no daemon, channel or profile change. A `/nix` that exists is refused before any download. |
| A store path is installed by its signature and digest | `installStorePath` gives the substituter, its one key and `require-sigs` as options, drops the runner's `NIX_*` variables, and compares the NAR's digest. Tests cover both refusals. |
| A chain is installed in order, each inside the ones before it | `installSetups` folds over the chain, installs nothing for a setup that is given, and runs no entering command. Tests cover both chains. |
| A setup the action cannot install is refused first | `planSetups` passes over the whole answer first. Tests cover `mise`, a missing archive, and nix and devenv on macOS. |
| A pool that names no setup gets none | `installSetups` says so and answers an empty environment. Tests cover the job with and without its own `PROTO_HOME`. |
| The action keeps no cache of a setup | Every setup is in the run's folder or `/nix`, and the post step removes both. No code saves a cache. |
| The answered proto installs a Rust with rustc and cargo | The live run of `action:live-rust` below. |
| A live check proves the answered proto's Rust | `live-rust.ts`, tagged `check-live`. Its log names proto 0.64.2, the toolchain `1.99.1-aarch64-apple-darwin`, and `rustc` and `cargo` 1.99.1. |
| A live check proves devenv on Linux | `live-devenv.ts`, tagged `check-live`. Its log says, for Linux on ARM64 and on X64, that `devenv print-dev-env` exited 0, that `hello` ran, and that `/nix` no longer exists. |

The seven removed requirements have no code left, and the Purpose is
written again.

## claimed-run

"Every refusal comes before the first act" is met: `checksRun` reads the
event, the inputs, the pin of sluice and the machine, in that order,
before it makes the run's folder. A test holds the wrong pin and the wrong
input together to the input's refusal, with no act.

## checkout-release

"Everything the action wrote goes with the job" is met: `checksPost`
releases, removes the run's folder, and then removes `/nix` only where the
state `nix` is saved, which `installNix` does before the installer starts.
Tests cover the order, a half-made `/nix`, a `/nix` that is not the run's,
and a removal that fails.

## Not proven here

The live check of devenv ran in containers, not on GitHub's own image. As
design.md's risks say, the first run of the cloud's archive pool is the
proof there.
