# claimed-run Specification

## Purpose
The checks action's run of a pool's claimed run, or of a pull request's head: what it reads from the event and its inputs, the clone it runs sluice in, `sluice job run` on the run's own machine, what its programs see, and the outputs it gives the repository's own steps.

## Requirements

### Requirement: A dispatch's run is its claim on its branch

On a `workflow_dispatch`, the checks action SHALL read the claim and the
branch from the event file's inputs `claim` and `branch`, and run that
claimed run. An empty value SHALL count as not named
(`sluice-runs-in-a-workflow-by-its-own-action@fbaccfb06e52`).

#### Scenario: A dispatch from the leading host

- **WHEN** the event is a `workflow_dispatch` whose inputs name the claim `pool/github/4` and the branch `main`
- **THEN** the action runs `sluice job run --claim pool/github/4 --branch main`

#### Scenario: A dispatch with no claim

- **WHEN** the dispatch's input `claim` is empty
- **THEN** the step fails naming the input `claim`, and nothing is downloaded, written or run

### Requirement: A pull request's run is its head on each system

On a `pull_request`, the checks action SHALL run the pull request's head
commit for its base branch on the system that its input `system` names.
A pull request with no `system` SHALL be refused, and a dispatch that
names `system` too, since its claim names its system.

#### Scenario: A pull request's head on linux-x64

- **WHEN** the event is a `pull_request` whose head is `4f2c9e1` onto `main`, and the input `system` is `linux-x64`
- **THEN** the action runs `sluice job run --head 4f2c9e1 --branch main --system linux-x64`

#### Scenario: A pull request with no system

- **WHEN** the event is a `pull_request`, and the input `system` is empty
- **THEN** the step fails naming the input `system`, and nothing is downloaded, written or run

### Requirement: Any other event is refused

The checks action SHALL refuse every event other than
`workflow_dispatch` and `pull_request`, naming it, before it downloads,
writes or runs anything.

#### Scenario: A push

- **WHEN** the event is a `push`
- **THEN** the step fails naming `push`, and nothing is downloaded, written or run

### Requirement: Every refusal comes before the first act

The checks action SHALL read and refuse the event, its inputs, its pin of
sluice and the runner's machine before its first download, file or
process. Each input's refusals SHALL be one table of cases, each answer
compared as a snapshot (`wrong-input-is-one-table-of-cases-for-each-input`).

#### Scenario: A wrong pin and a wrong input together

- **WHEN** the event is a `pull_request` with no `system`, and `action/release.json` is malformed
- **THEN** the step fails on the first refusal in its order, and nothing is downloaded, written or run

### Requirement: sluice runs in the action's own clone

The action SHALL clone the repository into the run's own folder, with
the remote `origin` at the job's server, the commit that it runs checked
out detached, and the input `token` authorizing `origin` for sluice's own
fetches. The token SHALL reach git by its configuration, never by an
argument, and every `sluice job` command SHALL run in that clone.

#### Scenario: A dispatch's clone

- **WHEN** the event is a `workflow_dispatch` at the commit `9a1c0de`
- **THEN** the clone's `HEAD` is `9a1c0de`, its `origin` answers sluice's fetches with the token, and no process's arguments hold the token

#### Scenario: A pull request's clone

- **WHEN** the event is a `pull_request` whose head is `4f2c9e1`
- **THEN** the clone's `HEAD` is `4f2c9e1`, not the merge commit that the event names

### Requirement: The run's own machine is a GitHub-hosted runner alone

The action SHALL pass `--own-machine` to `sluice job run` where
`RUNNER_ENVIRONMENT` is `github-hosted`, and on no other runner. It SHALL
not guess the machine from anything else
(`a-pools-runner-holds-the-sandbox-as-the-runs-own-machine@0ca915b0a864`).

#### Scenario: A runner GitHub hosts

- **WHEN** `RUNNER_ENVIRONMENT` is `github-hosted`
- **THEN** `sluice job run` is given `--own-machine`

#### Scenario: A self-hosted runner

- **WHEN** `RUNNER_ENVIRONMENT` is `self-hosted`, or is not set
- **THEN** `sluice job run` is not given `--own-machine`

### Requirement: The run keeps its report and names its checkout

The action SHALL run `sluice job run` with `--out` and `--checkout`
naming the run's own folder. Where the checkout file names a checkout, it
SHALL set the output `checkout` and `SLUICE_CHECKOUT` for the job to its
first line, whatever sluice's exit.

#### Scenario: A run that kept its report

- **WHEN** `sluice job run` exits 0, and its checkout file's first line is `/home/runner/work/_temp/sluice/places/main-4`
- **THEN** the step passes, its output `checkout` is that path, and each later step sees `SLUICE_CHECKOUT` naming it

### Requirement: A run that kept no report fails the step

Where `sluice job run` exits other than 0, the action SHALL fail the step
naming its exit code and its last words, after it sets `checkout` where
the file names one. The repository's own steps SHALL then run only as
their own conditions allow.

#### Scenario: A run that reported nothing

- **WHEN** `sluice job run` exits 3, saying that the run reported nothing
- **THEN** the step fails naming 3 and those words, and the post step still releases and keeps what the run left

### Requirement: No program of the run sees the action's inputs or the runner's tokens

Each program that the action runs SHALL run with the runner's variables
less each whose name begins `INPUT_` or `STATE_`, and less the runner's
runtime token, its results, cache and runtime addresses, and its
identity token request. A check SHALL never obtain them through sluice
(`a-launched-run-runs-in-one-job-and-is-signed-in-another@f2ca38c4e15a`).

#### Scenario: The runner's runtime token

- **WHEN** the runner gives the action `ACTIONS_RUNTIME_TOKEN` and `ACTIONS_RESULTS_URL`
- **THEN** neither variable reaches `git`, `tar` or any `sluice` command that the action runs

#### Scenario: The input token

- **WHEN** the input `token` holds `ghs_ab`
- **THEN** no program's variables hold `INPUT_TOKEN` or the value `ghs_ab`

### Requirement: A stopped step stops its run

When the runner stops the step, the action SHALL pass the signal to the
`sluice job run` it started and wait for it to end, so sluice releases
its checkout at once and writes no checkout file.

#### Scenario: A cancelled workflow run

- **WHEN** the workflow run is cancelled while `sluice job run` runs the checks
- **THEN** `sluice job run` receives the signal, and the action ends after it
