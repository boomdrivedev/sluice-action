# Proposal

## Why

The checks action asks `sluice job setup` for the pool's setup, and
installs each setup that the answer names. sluice's and timber's pools
need proto. But deneb's sluice 0.133.0, which reads `.config/sluice.toml`
on every landing, refuses a `setup` key under `[pools.<name>]`. So
sluice's and timber's mains cannot carry `setup = "proto"`, `sluice job
setup` answers `{"pool":"github","setup":[]}`, the action installs
nothing, and every pool run fails at `[tests] toolchain`.

The person chose on 2026-12-17, on boomdrive-design's card, that
sluice-action installs proto where the pool names no setup. deneb stays
on 0.133.0, and the hosts do not move.

## What Changes

- Where `sluice job setup`'s answer names no setup, the checks action
  installs proto exactly as it installs a named `proto`: from the release
  and the digests that `action/setups.json` pins, into the run's own
  proto home. `sluice job run` and the post step's `sluice job release`
  run with it, and the job's later steps get `PROTO_HOME` and proto's
  folders. The step's log says that the pool named no setup.
- This departs from
  `a-pool-names-the-setup-of-its-machines@0f8ba9b0548e`, point 4: "A
  pool that names no setup takes the job's own environment." It departs
  too from
  `a-tool-runs-in-a-workflow-only-as-one-step-of-its-own-action@f003ba29d660`,
  whose action installs each setup that the policy names "and installs
  nothing else". deneb's 0.133.0 refuses a pool's `setup` key, and the
  person chose this on 2026-12-17.
- An answer that names a setup is installed as before. An answer that
  sluice refuses, an answer of another form, and a setup that the action
  does not pin are refused as before, with no setup downloaded.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `pool-setup`: a pool that names no setup runs under proto, from its
  pin.

## Out of scope

- sluice's pin, `action/release.json`, stays the prerelease
  `sluice-a70d071`.
- Nothing outside the action changes: no host moves from sluice 0.133.0,
  and no repository's policy changes.
- The removal of this default waits on sluice's next release. The commit
  that takes it into `action/release.json` removes this default, with the
  stuck release's cleanup
  (`a-tools-workflows-run-its-release-or-a-stuck-releases-fix-build@dead0e25f435`,
  point 7). From then, a pool that needs proto names it.

## Impact

- `action/src/setup.ts`: `installSetups` installs proto where the answer
  names no setup.
- `action/src/checks-run.ts`: its comment.
- `action/src/setup.test.ts`, `action/src/checks-run.test.ts`: the tests
  of an answer with no setup, with proto and refused.
- `README.md`: the checks action's order and its setups.
