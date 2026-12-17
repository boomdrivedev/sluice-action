# Design

## Context

`sluice job setup --json` answers `{"pool":"<name>","setup":[...]}`.
sluice at the action's pin, `sluice-a70d071`, answers `"setup":[]` for a
pool that names none, as its own test of `job setup` shows. The action
reads that answer, refuses any other form, and hands the names to its
install of setups, which refuses a name it does not pin before any
download and installs proto from `action/setups.json`. The main step
saves to the state that proto is installed, and the post step gives
`sluice job release` the run's proto home from that state.

## Goals / Non-Goals

**Goals:**

- A pool that names no setup runs its checks, its release and the job's
  later steps under the pinned proto, as a pool that names `proto` does.
- Every refusal stays as it is, and comes before any setup's download.

**Non-Goals:**

- Any change to sluice's pin, to sluice, or to a repository's policy.
- A setup other than proto as the default.

## Decisions

1. **The default lives where the setups are installed.** The install of
   setups takes the answer's names, and where there are none it installs
   proto. The main step's save of the state and the post step's release
   then work as for a named `proto`, with no second path. Not taken: a
   default in the reading of the answer, which would make the answer say
   what sluice did not.
2. **Only an empty list counts as no setup.** An answer with no `setup`
   key is of another form, and is refused as before, since sluice always
   writes the key.
3. **The step's log says so.** Before it installs proto for a pool that
   names none, the action prints `sluice job setup names no setup, so
   sluice-action installs proto`, so a reader of the run sees why proto
   came where the policy named none.
4. **The departure is named where it is made.** The code's comment and
   the commit name `a-pool-names-the-setup-of-its-machines@0f8ba9b0548e`,
   point 4, and
   `a-tool-runs-in-a-workflow-only-as-one-step-of-its-own-action@f003ba29d660`,
   which installs no setup the policy does not name, the person's choice
   of 2026-12-17, and the commit that removes
   it: the one that takes sluice's next release, with the stuck release's
   cleanup
   (`a-tools-workflows-run-its-release-or-a-stuck-releases-fix-build@dead0e25f435`,
   point 7). The default guides no other work, so no claim is proposed
   to Boom for it
   (`boom-holds-an-invariant-or-a-decision-only-where-it-guides-other-work@4dcc6e3ee1d4`).

## Risks / Trade-offs

- A repository whose pool needs no setup, and whose checks run in the
  job's own environment, now gets proto on its `PATH` too. The run's
  proto home starts empty, and its `shims` holds a tool only once the
  checkout's `.prototools` pins it and sluice's equipping installs it, so
  a checkout with no `.prototools` sees no change but the download.
- Until the commit that removes it lands, the action's behavior differs
  from sluice's decision for a pool that names no setup.
