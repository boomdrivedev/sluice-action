# run-signing Specification

## Purpose
The sign action's signature of a pool's runs: which runs it signs and from which reports, what it runs and holds, the keyless signature with the workflow's own identity, and the signed result that it leaves on the workflow run for the leading host to read.

## Requirements

### Requirement: A dispatch's sign job signs its claimed run

On a `workflow_dispatch`, the sign action SHALL take the artifact
`sluice-run` of its own workflow run, and run `sluice job sign --claim
<claim> --branch <branch> --from <report> --out <sign>` in its clone, the
claim and the branch read from the event's inputs.

#### Scenario: A claimed run that kept its report

- **WHEN** the dispatch names `pool/github/4` on `main`, and the workflow run holds `sluice-run`
- **THEN** the action runs `sluice job sign --claim pool/github/4 --branch main` with `--from` holding that artifact's files

#### Scenario: A checks job that kept no report

- **WHEN** the workflow run holds no `sluice-run`
- **THEN** the action runs `sluice job sign` with an empty `--from` folder, which writes no subjects, signs nothing, says that the run kept no report, and passes

### Requirement: A pull request's sign job signs each system's run of its head

On a `workflow_run` of `sluice-pr`, the sign action SHALL take each
artifact `sluice-run-<system>` of the triggering run, fetch the head
commit into its clone, and run `sluice job sign --head <head> --branch
<base> --system <system>` once for each, the head read from the event's
run's `head_sha`.

#### Scenario: A head run on two systems

- **WHEN** the triggering run of head `4f2c9e1` holds `sluice-run-linux-x64` and `sluice-run-linux-arm64`, and its base is `main`
- **THEN** the action runs `sluice job sign --head 4f2c9e1 --branch main` once with `--system linux-x64` and once with `--system linux-arm64`, each from its own artifact

### Requirement: A head's base comes from GitHub's list of its commit's pull requests

The sign action SHALL read a head's base from GitHub's list of the head
commit's pull requests, `GET /repos/{repository}/commits/{head}/pulls`,
with the input token: the one base of the pull requests whose head is
the event's run's `head_branch` of its `head_repository`. It SHALL never
read the base from the event's `pull_requests`, which GitHub empties
once the pull request closes, or from an artifact.

#### Scenario: A pull request that closed before its run ended

- **WHEN** the event's run names no pull request, and GitHub lists one closed pull request of its head branch and repository, onto `main`
- **THEN** the action signs each system's run of the head for `main`

#### Scenario: A head with no pull request, or with two bases

- **WHEN** GitHub lists no pull request of the head's branch and repository, or lists them onto two different bases
- **THEN** the step fails saying that the head has no base, or naming each base with its pull requests, signs nothing, and never reads the head as a fork's

#### Scenario: A token that cannot read pull requests

- **WHEN** GitHub's list answers 403
- **THEN** the step fails naming the answer and the permission `pull-requests: read`, and signs nothing

### Requirement: A fork's head is signed by nothing

Where the event's run's `head_repository` is not the repository that
the workflow runs in, the sign action SHALL sign nothing of the head,
download nothing, say that the head is a fork's, and pass. It SHALL
read this from the event alone, never from an artifact, which the pull
request's code could write, and SHALL never read an error as a fork's.

#### Scenario: A fork whose artifact claims the base repository

- **WHEN** the event's run's head repository is a fork, and its artifact `sluice-run-linux-x64` holds a report that names the base repository
- **THEN** the action downloads nothing and signs nothing, says that the head is a fork's, and passes

### Requirement: The sign action refuses any other event and a job with no identity

The sign action SHALL refuse every event other than `workflow_dispatch`
and `workflow_run`, and a job that is given no identity token request,
before it downloads, writes or runs anything, naming what is missing.

#### Scenario: A job without id-token write

- **WHEN** `ACTIONS_ID_TOKEN_REQUEST_URL` is not set
- **THEN** the step fails saying that the job needs `id-token: write`, and nothing is downloaded, written or run

#### Scenario: A push

- **WHEN** the event is a `push`
- **THEN** the step fails naming `push`, and nothing is downloaded, written or run

### Requirement: The sign job runs none of the combination's code

The sign action SHALL install no setup and run no program of the
combination's tree, its runner or its hooks: `git` and `sluice job sign`
alone read the tree. It SHALL hold no key but a signing key of its own
that lives in memory for one signature
(`a-launched-run-runs-in-one-job-and-is-signed-in-another@f2ca38c4e15a`).

#### Scenario: A combination whose tree pins tools

- **WHEN** the combination's tree holds `.prototools` and `devenv.nix`
- **THEN** no `proto`, `moon`, `nix` or `devenv` runs or is downloaded in the sign job

#### Scenario: The signing key

- **WHEN** a statement is signed
- **THEN** no file that the action wrote holds the private key, and no program that it ran was given it

### Requirement: No program of the sign job sees its identity

Each program that the sign action runs SHALL run with the runner's
variables less each whose name begins `INPUT_` or `STATE_`, the
runner's runtime token and its addresses, and the identity token
request, so only the action itself asks for the job's identity.

#### Scenario: sluice job sign's variables

- **WHEN** the sign job runs `sluice job sign`
- **THEN** neither `ACTIONS_ID_TOKEN_REQUEST_URL` nor `ACTIONS_ID_TOKEN_REQUEST_TOKEN` reaches it

### Requirement: Each statement is signed keylessly with the workflow's identity

For each `sluice job sign` that writes subjects, the action SHALL make
the in-toto statement of those subjects, the predicate type and the
predicate, sign it in a DSSE envelope with a key whose certificate
Sigstore's certificate authority issues for the job's identity token, and
make a Sigstore bundle of it.

#### Scenario: A signed pass

- **WHEN** `sluice job sign` writes subjects for a pass of `cli:build`, with its predicate type and predicate
- **THEN** the bundle's envelope holds the statement of those subjects, that predicate type and that predicate, under the payload type `application/vnd.in-toto+json`, and its certificate names the workflow and ref the job ran from

### Requirement: The instance is the one GitHub uses for the repository

For a public repository, the action SHALL sign through Sigstore's
public-good instance and enter the envelope in its transparency log; for
any other, through GitHub's own instance with a timestamp from its
timestamp authority, as sluice's hosts verify each
(`the-leading-host-records-a-pools-signed-result@46f640ae22ba`).

#### Scenario: A public repository

- **WHEN** the event's repository is public
- **THEN** the bundle holds a certificate from the public-good instance and its transparency log's entry with its inclusion proof

#### Scenario: A private repository

- **WHEN** the event's repository is private
- **THEN** the bundle holds a certificate from GitHub's instance and an RFC 3161 timestamp, and no transparency log entry

### Requirement: A signing service that refuses fails the step

Where the identity token, the certificate, the log entry or the
timestamp is refused, the action SHALL fail the step naming the service
and its answer, leave no signed result for that run, and keep no key.

#### Scenario: A certificate authority that refuses the token

- **WHEN** the certificate authority answers 401
- **THEN** the step fails naming the certificate authority and 401, and no `sluice-signed` artifact is kept

### Requirement: The signed result is left on the workflow run

The sign action SHALL keep each bundle as `bundle.json` in an artifact of
its own workflow run: `sluice-signed` for a claimed run, and
`sluice-signed-<system>` for a head's run on `<system>`. It SHALL write
no record, and push nothing
(`the-leading-host-records-a-pools-signed-result@46f640ae22ba`).

#### Scenario: A claimed run signed

- **WHEN** the claimed run `pool/github/4` is signed
- **THEN** the sign job's workflow run holds `sluice-signed` with `bundle.json`, and no ref of the repository moved

#### Scenario: A head signed on linux-x64

- **WHEN** a head's run on `linux-x64` is signed
- **THEN** the sign job's workflow run holds `sluice-signed-linux-x64` with `bundle.json`

### Requirement: The sign action's files go with the job

The sign action SHALL keep every file that it writes, sluice, its clone,
the reports and the bundles, in a folder of the run's own, and its post
step SHALL remove that folder whatever the step came to.

#### Scenario: After a sign job

- **WHEN** the sign job ends, with any outcome
- **THEN** the sign action's folder no longer exists
