# Design

## Context

See proposal.md for the motivation. What stands today:

- `checksRun` in `action/src/checks-run.ts` prints a failure's words as
  `::error::` and answers 1. `readSetupAnswer` and `installSetups` answer
  their failures as words. An exception reaches `runStep` in `entry.ts`,
  which prints it.
- The run's out folder is `<run>/out`, which `sluice job run --out` makes.
  After a failed setup it does not exist.
- The post step zips every file under that folder and keeps the zip as
  the artifact that the state names. It needs only the state `sluice`,
  which is saved before the clone. So it needs no change.
- sluice's half defines the contract in its `actions-pool` spec: `why`,
  and `step`, one line. Its reader takes the folder only where it holds
  `why` or a report.
- With a `why` and no report, `sluice job sign` of the pinned
  `sluice-aa6d00d` says that there is nothing to sign and exits 0. The
  leading host records the run by its own sluice. That of sluice's `main`
  counts such a run toward nothing already, and passes over `step`.

## Goals / Non-Goals

**Goals:** one place that hands over a failed setup, whatever failed in
it.

**Non-Goals:** a list of steps in the action. It writes `setup` alone,
and every other step is `sluice job run`'s to name.

## Decisions

### 1. The setup is one phase with one end

In `checks-run.ts`, the part from the call of `sluice job setup` to
`saveSetup` becomes one function that answers a `Checked` setup
environment. `checksRun` hands over at that one place where it answers
words. The function turns an exception into words, as `runStep` does, so
a full disk is handed over like a wrong digest.

*Not taken:* a hand-over in `fail`. It would cover the clone and `sluice
job run` too, and overwrite what sluice wrote.

*Not taken:* a flag that has `sluice job setup` write the files. It
covers that command's failure and not the install's.

### 2. The words are those of the step's error

`why` is `could not start: ` and exactly the words that `::error::`
prints, with no newline added, the form that `sluice job run` writes.
They may hold several lines. The action cuts nothing, since sluice caps
what it keeps. A refusal never holds the token's value (`checked.ts`).

### 3. The error is printed first, then `step`, then `why`

`folder.ts` gains the writer, beside the folder's layout. It makes the
out folder with mode 0700 and each file with 0600. `why` goes last,
because sluice reads the folder by it: a hand-over cut short between the
two reads as lost, never as a fault with the wrong step. The error is
printed first, so a write that fails too hides nothing.

### 4. A pull request's head is handed over too

The same code runs for both events, so a head's failed setup leaves
`sluice-run-<system>` with the two files. `sluice job sign` signs nothing
of it, and a head's run writes no state.

*Not taken:* a dispatch alone. It adds a branch, and hides the reason
from whoever reads the head's artifacts.

## Risks / Trade-offs

- [A setup that is stopped by the job's time limit can read as one that
  could not start] → True of it: no check ran. A cancelled workflow run
  has no sign job, so its claim lapses, as now.
- [A setup that always fails blames nobody and is tried again] → sluice's
  half shows the fault and spaces the tries.
- [An artifact is not masked as the log is] → The words are of the
  setup alone, and no program of the setup is given the token in its
  arguments or its variables.

## Migration Plan

Nothing to migrate. A workflow has the hand-over once it names a version
of the action that holds it. To go back, it names the version before.
