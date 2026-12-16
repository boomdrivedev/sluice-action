# sluice-install Specification

## Purpose
Installs, for one run of either action, the sluice that the action's tree pins, a release or a stuck release's fix build, for the runner's machine, and only an archive whose bytes the pin vouches for.

## Requirements

### Requirement: Each action installs the sluice its tree pins

Each action SHALL install the sluice that `action/release.json` names,
from `github.com/boomdrivedev/sluice`, and run sluice from that install
alone. A version `<x.y.z>` SHALL name the release tagged `v<x.y.z>`. A
fix build SHALL be named by its prerelease's tag, `sluice-<commit>`
(`a-tools-workflows-run-its-release-or-a-stuck-releases-fix-build`).

#### Scenario: A release on an X64 runner

- **WHEN** `action/release.json` names sluice `0.135.0`, and the runner is Linux on X64
- **THEN** the action downloads `https://github.com/boomdrivedev/sluice/releases/download/v0.135.0/sluice-x86_64-linux.tar.gz`, and each sluice command of the run is that archive's `sluice`

#### Scenario: A fix build

- **WHEN** `action/release.json` names `sluice-e181483`, and the runner is Linux on ARM64
- **THEN** the action downloads `https://github.com/boomdrivedev/sluice/releases/download/sluice-e181483/sluice-aarch64-linux.tar.gz`

#### Scenario: A runner whose PATH holds sluice

- **WHEN** the runner's `PATH` holds a `sluice` of another version
- **THEN** the action still downloads the pinned archive, and runs no `sluice` from the runner's `PATH`

### Requirement: The runner's machine picks the archive

The action SHALL take `sluice-x86_64-linux.tar.gz` on Linux on X64,
`sluice-aarch64-linux.tar.gz` on Linux on ARM64 and
`sluice-aarch64-darwin.tar.gz` on macOS on ARM64. On any other runner
it SHALL fail naming the runner's system and machine, before it
downloads anything.

#### Scenario: A macOS runner

- **WHEN** the runner is macOS on ARM64
- **THEN** the action downloads `sluice-aarch64-darwin.tar.gz`

#### Scenario: A Windows runner

- **WHEN** the runner is Windows on X64
- **THEN** the step fails naming Windows and X64, and nothing is downloaded

### Requirement: An archive runs only once its digest matches the pin's

The action SHALL compute the SHA-256 of the downloaded archive, and
SHALL extract and run it only where the digest equals the one that
`action/release.json` names for that archive. Where they differ, it
SHALL fail naming the archive and both digests, and extract nothing.

#### Scenario: An archive replaced after the pin

- **WHEN** the downloaded `sluice-x86_64-linux.tar.gz` has a digest other than the one the pin names for it
- **THEN** the step fails naming the archive, the digest the pin names and the digest downloaded, and no sluice is extracted or run

### Requirement: A download that fails is the step's failure

Where the archive cannot be downloaded, the action SHALL fail naming the
archive's address and the answer it got, the HTTP status or the error's
words, and SHALL run nothing.

#### Scenario: A pin whose release has no such archive

- **WHEN** the archive's address answers 404
- **THEN** the step fails naming the address and 404, and no sluice runs

### Requirement: A release's install writes its version and a fix build's none

Where the pin names a release, the action SHALL write its version, one
line, to `sluice.version` beside the extracted binary, as sluice reads
it (`a-tool-reads-its-version-from-the-package-that-installed-it@a33ec83c0784`).
Where the pin names a fix build, it SHALL write no `sluice.version`, so
the binary gives no version.

#### Scenario: A release

- **WHEN** the pin names sluice `0.135.0`
- **THEN** `sluice.version` beside the installed `sluice` holds `0.135.0`

#### Scenario: A fix build

- **WHEN** the pin names `sluice-e181483`
- **THEN** no `sluice.version` stands beside the installed `sluice`

### Requirement: sluice is installed in the run's own folder alone

The action SHALL extract sluice into a folder of the run's own under the
runner's temporary folder, and SHALL put sluice's folder on no later
step's `PATH`, so the workflow holds no command of sluice's.

#### Scenario: A later step of the job

- **WHEN** a step after the checks action runs `command -v sluice`
- **THEN** it finds no `sluice` that the action installed

### Requirement: The pin names one sluice and every archive's digest

`action/release.json` SHALL name `sluice` as a version `<x.y.z>` or a
fix build `sluice-<commit>`, of 7 to 40 hexadecimal digits, and the
SHA-256 of each of the three archives. An action whose pin names
anything else, or `0.0.0`, SHALL fail naming the file and the key,
before its first download, file or process.

#### Scenario: A pin of 0.0.0

- **WHEN** `action/release.json` names sluice `0.0.0`
- **THEN** the step fails saying that the tree pins no sluice, and nothing is downloaded, written or run

#### Scenario: A pin of another form

- **WHEN** `action/release.json` names sluice as `latest`
- **THEN** the step fails naming `action/release.json` and `sluice`, and nothing is downloaded, written or run

#### Scenario: A pin that lacks the macOS archive

- **WHEN** `action/release.json` names no digest for `sluice-aarch64-darwin.tar.gz`
- **THEN** the step fails naming `action/release.json` and `sluice-aarch64-darwin.tar.gz`, on every runner

### Requirement: The gate holds the pin

A check-static task SHALL fail, naming each finding, where
`action/release.json` does not name one sluice release or fix build with
the SHA-256 of all three archives, or names `0.0.0`, or where
`action/package.json` names a version
(`no-file-of-a-tree-carries-a-version`).

#### Scenario: A pin of 0.0.0

- **WHEN** `action/release.json` names sluice `0.0.0`
- **THEN** the task fails naming `action/release.json` and `0.0.0`

#### Scenario: A manifest with a version

- **WHEN** `action/package.json` names the version `1.0.0`
- **THEN** the task fails naming `action/package.json` and its version

### Requirement: The pin moves by an ordinary commit

A script SHALL take one sluice version or fix build tag, refuse any
other form before it downloads anything, download the three archives
from that release, refuse a release that lacks any of them, and write
`action/release.json` with each archive's SHA-256. It SHALL write no
other file, and make no commit and no tag.

#### Scenario: A move to a fix build

- **WHEN** the script is given `sluice-0a1b2c3`, whose prerelease holds the three archives
- **THEN** `action/release.json` names `sluice-0a1b2c3` and the SHA-256 of each archive as downloaded, and no other file of the tree changed

#### Scenario: A release with no ARM64 Linux archive

- **WHEN** the script is given `0.135.0`, whose release has no `sluice-aarch64-linux.tar.gz`
- **THEN** it fails naming `sluice-aarch64-linux.tar.gz`, and `action/release.json` is as it was
