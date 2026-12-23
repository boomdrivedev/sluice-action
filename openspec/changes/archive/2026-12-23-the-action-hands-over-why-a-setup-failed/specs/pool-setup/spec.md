# Spec Delta

## ADDED Requirements

### Requirement: A setup that fails is handed over as a run that could not start

Where `sluice job setup` fails, or a setup of its answer cannot be
installed, the action SHALL write two files into the run's `--out`
folder: `why`, which holds `could not start: ` and the words that the
step fails with, and `step`, which holds `setup`. The step SHALL still
fail with those words
(`a-run-whose-gate-never-started-blames-no-one@37faf01a03a0`).

#### Scenario: sluice job setup fails

- **WHEN** a dispatch's `sluice job setup` exits 1, saying "main's policy names no pool other on GitHub"
- **THEN** `why` holds "could not start: sluice job setup exited 1: main's policy names no pool other on GitHub", `step` holds "setup", and the step fails with the same words

#### Scenario: An archive with another digest

- **WHEN** the downloaded proto archive has a SHA-256 other than the answer's
- **THEN** `why` holds "could not start: " and the words that name the archive and both digests, `step` holds "setup", and no checks run

#### Scenario: A setup refused before its download

- **WHEN** the answer names `mise`, which the action cannot install
- **THEN** `why` holds "could not start: " and the words that name `mise`, and `step` holds "setup"

#### Scenario: An install that stops on an error of the runner

- **WHEN** a file of a setup cannot be written, since the runner's disk is full
- **THEN** `why` holds "could not start: " and the error's words, `step` holds "setup", and the step fails

#### Scenario: The artifact of a failed setup

- **WHEN** a dispatch's setup failed, and the post step ends
- **THEN** the workflow run holds the artifact `sluice-run`, whose files are `step` and `why`

### Requirement: Only a failed setup is handed over by the action

The action SHALL write neither `why` nor `step` for a failure before it
runs `sluice job setup`, nor once it has started `sluice job run`, whose
folder holds what sluice wrote. A job that leaves no `why` SHALL stay one
that sluice reads as lost
(`a-pools-job-start-is-its-claim-and-a-lost-job-lapses@2c6ae21c12a2`).

#### Scenario: A clone that fails

- **WHEN** the action installed sluice, and `git fetch` of the run's commit exits 128
- **THEN** the step fails with git's words, the `--out` folder holds no file, and the post step keeps no artifact

#### Scenario: sluice job run says why itself

- **WHEN** the setup is installed, and `sluice job run` exits 3 after it wrote `why`
- **THEN** `why` is as `sluice job run` wrote it, and the action writes no `step`
