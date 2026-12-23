# Proposal

## Why

Where the pool's setup cannot be installed, or `sluice job setup` fails,
the checks action fails its step and leaves nothing on the workflow run.
sluice then reads the run as lost, and it counts toward blaming a
submission for a machine that never ran a check. The invariant
`a-run-whose-gate-never-started-blames-no-one@37faf01a03a0` says that
such a run blames nobody, and that its step and words are kept.

## What Changes

- Where `sluice job setup` fails, or a setup that it answers cannot be
  installed, the action writes two files into the run's out folder:
  `why`, which holds `could not start: ` and the words of the failure,
  and `step`, which holds `setup`.
- The post step keeps them as it keeps a report, in the artifact
  `sluice-run`, or `sluice-run-<system>` for a pull request's head. sluice
  reads the run as one that could not start.
- The step still fails with the same words, and no check runs.
- A job that fails before it asks for the setup, or that is lost, hands
  over nothing, and sluice reads it as lost, as now.

Out of scope:

- What sluice does with the two files: it keeps the fault, shows it and
  waits before the next try. That is the change
  `a-pools-run-that-cannot-start-is-shown-and-tried-again-after-a-wait`
  in boomdrivedev/sluice. The two may land in either order.
- A failure to install sluice itself or to clone the repository. No
  change is planned for it.
- Which revision `sluice job setup` reads the setup from. It waits on the
  change `a-pools-run-installs-what-the-tree-under-test-names` in
  boomdrivedev/sluice.
- Moving the action's commit in any workflow or policy. Each repository
  takes the new version by its own later commit.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `pool-setup`: a setup that fails is handed over with its step and its
  words, and a failure before the setup hands over nothing.

## Impact

- `action/src/checks-run.ts` and `action/src/folder.ts`, with the tests of
  the main step and of the post step.
- `README.md`: what the checks action's artifacts hold.
- No input, output, permission, workflow or dependency changes, and the
  pin of sluice stays.
