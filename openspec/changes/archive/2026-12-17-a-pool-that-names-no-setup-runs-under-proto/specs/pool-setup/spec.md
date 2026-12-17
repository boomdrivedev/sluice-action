## MODIFIED Requirements

### Requirement: The checks action reads the pool's setup from sluice

Before the run, the checks action SHALL run `sluice job setup --branch
<branch> --json`, with `--claim <claim>` for a dispatch, in its clone,
and install each setup that its answer names in their order
(`a-pool-names-the-setup-of-its-machines@0f8ba9b0548e`). Where the
answer names no setup, it SHALL install proto, as "A pool that names no
setup runs under proto" says. It SHALL read no policy file itself.

#### Scenario: A claimed run's pool that names proto

- **WHEN** the dispatch names the claim `pool/github/4` and the branch `main`, and `sluice job setup --claim pool/github/4 --branch main --json` prints `{"pool":"github","setup":["proto"]}`
- **THEN** the action installs proto before `sluice job run` starts

#### Scenario: A pull request's head

- **WHEN** the event is a pull request onto `main`, and `sluice job setup --branch main --json` prints `{"pool":"github","setup":["proto"]}`
- **THEN** the action installs proto before `sluice job run --head` starts

## ADDED Requirements

### Requirement: A pool that names no setup runs under proto

Where `sluice job setup`'s answer names no setup, `"setup":[]`, the
checks action SHALL say so in the step's log and install proto exactly
as for a pool that names `proto`. Every refusal of the answer SHALL stay
as before. This departs from
`a-pool-names-the-setup-of-its-machines@0f8ba9b0548e`, point 4, and
`a-tool-runs-in-a-workflow-only-as-one-step-of-its-own-action@f003ba29d660`,
while deneb's sluice 0.133.0 refuses a pool's `setup` key.

#### Scenario: A claimed run's pool that names no setup

- **WHEN** `sluice job setup --claim pool/github/4 --branch main --json` prints `{"pool":"github","setup":[]}`, `action/setups.json` pins proto `0.63.1`, and the runner is Linux on X64
- **THEN** the step's log says that `sluice job setup` names no setup and that sluice-action installs proto, the action downloads `proto_cli-x86_64-unknown-linux-gnu.tar.xz` of proto `0.63.1` and extracts it only once its digest is the pin's, and `sluice job run` runs with the run's `PROTO_HOME` and proto's `shims` and `bin` on its `PATH`

#### Scenario: The release after a run under the default

- **WHEN** the pool named no setup and the main step installed proto
- **THEN** the post step's `sluice job release` runs with the run's `PROTO_HOME` and proto's folders on its `PATH`, as after a pool that names proto

#### Scenario: An archive replaced after the pin, for a pool that names no setup

- **WHEN** the pool names no setup, and the downloaded proto archive has a digest other than the pin's
- **THEN** the step fails naming the archive and both digests, nothing is extracted, and no checks run

#### Scenario: An answer sluice refuses

- **WHEN** `sluice job setup` exits 1, or prints `{"pool":"github"}` with no setup
- **THEN** the step fails as before, no proto is downloaded, and no checks run
