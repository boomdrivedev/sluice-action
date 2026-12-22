# checkout-release Specification

## Purpose
The checks action's post step, after every other step of the job: the release of the checkout that the run kept, the run's report kept on the workflow run for the sign job, and the removal of everything the action wrote.

## Requirements

### Requirement: The post step releases the checkout after every other step

The checks action's post step SHALL run `sluice job release --checkout
<file> --out <dir>`, in the clone `sluice job run` ran in and with the
same variables, after every other step of the job, whatever the run and
those steps came to
(`a-pools-job-releases-its-checkout-before-it-ends@c9fef31c91e1`).

#### Scenario: After the repository's own steps

- **WHEN** the run kept its checkout, and a step of the repository's own ran in `$SLUICE_CHECKOUT` and failed
- **THEN** the post step runs `sluice job release` after that step, and the checkout is released

#### Scenario: A main step that installed no sluice

- **WHEN** the main step failed before it installed sluice
- **THEN** the post step runs no `sluice` command and keeps no report

### Requirement: The release binds the run's own machine as the run did

The post step SHALL pass `--own-machine` to `sluice job release` exactly
where the main step passed it to `sluice job run`: where
`RUNNER_ENVIRONMENT` is `github-hosted`, and on no other runner
(`a-pools-runner-holds-the-sandbox-as-the-runs-own-machine@0ca915b0a864`).

#### Scenario: A runner GitHub hosts

- **WHEN** `RUNNER_ENVIRONMENT` is `github-hosted`
- **THEN** both `sluice job run` and `sluice job release` are given `--own-machine`

#### Scenario: A self-hosted runner

- **WHEN** `RUNNER_ENVIRONMENT` is `self-hosted`
- **THEN** neither is given `--own-machine`

### Requirement: A release that fails is said and decides nothing of the run

Where `sluice job release` exits other than 0, the post step SHALL still
keep the run's report, and then fail naming the release's exit code and
its words. The report SHALL hold the release's failure in its `why`, as
sluice writes it.

#### Scenario: A release command that fails

- **WHEN** `sluice job release` exits 1
- **THEN** the report is kept on the workflow run first, and the post step then fails naming 1

### Requirement: The run's report is kept on the workflow run

The post step SHALL keep the run's `--out` folder, after the release, as
an artifact of the workflow run: `sluice-run` for a dispatch's claimed
run, and `sluice-run-<system>` for a pull request's head on `<system>`.
Where the folder holds no file, it SHALL keep no artifact and say so
(`a-launched-run-runs-in-one-job-and-is-signed-in-another@f2ca38c4e15a`).

#### Scenario: A dispatch's run

- **WHEN** a dispatch's run kept its report in its `--out` folder
- **THEN** the workflow run holds the artifact `sluice-run`, whose files are that folder's, at the paths they have under it

#### Scenario: A pull request's head on linux-arm64

- **WHEN** the input `system` is `linux-arm64`, and the run kept its report
- **THEN** the workflow run holds the artifact `sluice-run-linux-arm64`

#### Scenario: A run that kept nothing

- **WHEN** the `--out` folder holds no file
- **THEN** no artifact is kept, and the post step says that the run kept no report

### Requirement: A report that cannot be kept fails the post step

Where the workflow run refuses the artifact, the post step SHALL fail
naming the artifact and the answer it got, and SHALL still remove the
run's folder.

#### Scenario: A refused upload

- **WHEN** the runner's results service answers the artifact's creation with 403
- **THEN** the post step fails naming `sluice-run` and 403, and the run's folder no longer exists

### Requirement: Everything the action wrote goes with the job

The post step SHALL remove the run's own folder, with sluice, proto's
home, the clone, the report and every file that the action wrote,
whatever came before. Where the main step installed Nix, it SHALL then
remove `/nix`, after the release, and fail naming it where it cannot. It
SHALL remove no `/nix` that the main step did not make. It SHALL save no
Actions cache.

#### Scenario: After a run that installed proto

- **WHEN** the post step ends, with any outcome
- **THEN** the run's folder no longer exists, and no Actions cache entry was saved by the action

#### Scenario: After a run that installed Nix

- **WHEN** the main step installed Nix, or failed while it did
- **THEN** the post step releases the checkout first, and `/nix` no longer exists once it ends

#### Scenario: A runner whose Nix is its own

- **WHEN** the main step refused the pool's `nix` because `/nix` already existed
- **THEN** the post step leaves `/nix` as it was
