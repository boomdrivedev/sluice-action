# marketplace-action Specification

## Purpose
What each action's metadata says of it to GitHub and its Marketplace, what each takes and gives, and the README that shows a repository's whole pool workflows around the actions' one step in each job.

## Requirements

### Requirement: The root holds the one listed action

The repository's root SHALL hold one action metadata file, `action.yml`,
the checks action, named `Sluice Checks`, with a one-line description,
`author: boomdrivedev`, and the branding icon `git-merge` in `blue`
(`timbers-action-is-a-github-marketplace-action@ce4e1f263377`,
`sluice-runs-in-a-workflow-by-its-own-action@fbaccfb06e52`, point 1).

#### Scenario: The listing's metadata

- **WHEN** `action.yml` is read
- **THEN** its `name` is `Sluice Checks`, its `description` holds no line break, its `author` is `boomdrivedev`, and its `branding` is `git-merge` in `blue`, an icon and a color that GitHub supports

### Requirement: The sign action lives at sign/

`sign/action.yml` SHALL be the sign action, named `Sluice Sign`, with a
one-line description, used as `boomdrivedev/sluice-action/sign`. No
other folder of the tree SHALL hold an action metadata file.

#### Scenario: The sign action's metadata

- **WHEN** `sign/action.yml` is read
- **THEN** its `name` is `Sluice Sign`, its `description` holds no line break, and the tree holds no `action.yml` or `action.yaml` but the root's and `sign/`'s

### Requirement: Each action runs on Node 24 with no build

Each action SHALL declare `runs.using: node24`, its `main`, and a `post`
that runs after the job's other steps, each naming a TypeScript file of
the tree that Node runs as tagged.

#### Scenario: The checks action's runs

- **WHEN** `action.yml` is read
- **THEN** `runs.using` is `node24`, and `runs.main` and `runs.post` name files of the tree that exist

### Requirement: The checks action takes system and token and gives checkout

`action.yml` SHALL declare the optional inputs `system`, empty by
default, and `token`, the job's token by default, and the output
`checkout`. A dispatch's claim and branch, and a pull request's head and
base, SHALL come from the event, never from an input.

#### Scenario: A dispatch's step

- **WHEN** `sluice.yml`'s `checks` job holds `uses: boomdrivedev/sluice-action@<ref>` with no `with:`
- **THEN** the action runs the dispatch's claimed run

### Requirement: The sign action takes token alone

`sign/action.yml` SHALL declare one optional input, `token`, the job's
token by default, and no output.

#### Scenario: The sign job's step

- **WHEN** `sluice.yml`'s `sign` job holds `uses: boomdrivedev/sluice-action/sign@<ref>` with no `with:`
- **THEN** the action signs the dispatch's claimed run, or each system's run of the `sluice-pr` run that triggered it

### Requirement: The README shows the whole workflows

The README's first blocks SHALL be the whole `sluice.yml` and
`sluice-pr.yml` as `sluice init actions` writes them, each job's one
sluice step and the room for the repository's own steps. It SHALL then
cover each input and output, the setups the action knows, the signed
result it leaves, and how the pin moves.

#### Scenario: A reader copies the workflows

- **WHEN** a reader copies the README's two workflows into `.github/workflows/`
- **THEN** `actionlint` finds no error in either, and each job holds one step of a sluice action and no other step of sluice's
