# Verification

The work at `99820d9` holds against the change. Nothing is left for the
apply stage.

## Checks

`sluice exec bolt/sluices-action-says-why-a-run-could-not-start`, run once
on `99820d9` against `0be5bca`, exited 0 and ran no check: "ran nothing:
every required check runs only in a pool". It left out `#check-static` and
`#check-openspec`, which run only in the pool `forge`. So this stage has
no result of the format, lint and typecheck tasks: sluice's gate runs them.

This stage ran the check that each task names. Each of the five tests, by
its name, passed with one test counted, and the search of `README.md`
found its line. It ran no whole test layer.

## OpenSpec

- `openspec instructions apply --json`: `all_done`, all 6 tasks done.
- `openspec validate --strict`: the change is valid.

## pool-setup

### A setup that fails is handed over as a run that could not start

Met by `setUp` and its one end in `checksRun` (`action/src/checks-run.ts`),
and by `handOverSetup` (`action/src/folder.ts`), which writes `step` and
then `why`.

| Scenario | Proven by |
|---|---|
| sluice job setup fails | "a setup that fails hands over its step and the words of the step's error", with the scenario's own words. |
| An archive with another digest | The same test: `why` names the archive and both digests, and no `sluice job run` starts. |
| A setup refused before its download | The same test, with `mise`. |
| An install that stops on an error of the runner | "a setup that stops on an error of the runner hands over the error's words", whose `tar` throws ENOSPC. |
| The artifact of a failed setup | "a failed setup's step and why are kept as sluice-run". |

The first test runs each failure for a dispatch and for a pull request's
head. Both main-step tests hold that `::error::` has the words of `why`,
and that it is printed before the out folder exists.

### Only a failed setup is handed over by the action

Met by the one call of `handOverSetup`, between the clone and `sluice job
run`.

| Scenario | Proven by |
|---|---|
| A clone that fails | "a failure outside the setup hands over nothing of the action's": the out folder holds no file. "a run that kept nothing is still released, keeps no artifact, and says so" holds the post step's part, and passed here too. |
| sluice job run says why itself | The first of those tests: `why` is as the run wrote it, and there is no `step`. |

## Design and README

The four decisions of `design.md` are followed. `README.md` says under
"Setups" and in the table of the artifacts what a failed setup leaves.

## Not proven here

- The tests use a fake runner. No workflow run on GitHub has handed over a
  failed setup yet.
- Where the runner's disk is full, the write of the two files can fail
  too. The step then still fails with its first error printed, and sluice
  reads the run as lost where no `why` was written.
