# sluice-action

The GitHub Action that runs a sluice pool's claimed run on GitHub's
runner and signs it: `boomdrivedev/sluice-action` runs the run, and its
`sign` sub-action, `boomdrivedev/sluice-action/sign`, signs it. sluice is
boomdrivedev/sluice; its claims are in Boom, `boom query --repository
sluice`, and this repository's are `boom query --repository
sluice-action`.

## The family

This tool works with the others of the Boomdrive family: sluice (the
merge queue), Flume (places and their agents), Boomdrive (the runner),
timber, timber-action, weir and boom. Before designing or fixing a
behavior here, look at how sluice and the related tools do the same
thing, in their code and their claims, and reconcile rather than diverge.

## Structure

The drawing of what runs here and what it keeps, in C4, is `structure/sluice-action.c4`; the shared part comes from boomdrive, at the commit `devenv.yaml` pins.
A box or an arrow changes in the commit that changes its code, and `root:lint-structure` checks the drawing.

## Specs

A fix or a chore that changes what a spec in `openspec/specs/` states
edits that spec's text in the same commit as the fix. It writes no
OpenSpec change: no proposal, no design, no tasks and no archive. An
OpenSpec change stays the way a change, new behavior designed as one,
alters the specs: a proposal, a delta spec and tasks, validated with
`sluice exec main -- check-openspec` and archived with `openspec
archive`. The person decided this on 2026-12-18, after a timber fix wrote a whole
OpenSpec change for a version-rule fix: "It just seems ridiculous to
write an OpenSpec change for what amounts to one tiny config version
fix". OpenSpec's skills and commands under `.claude/` are tracked as the
OpenSpec `devenv.nix` pins writes them, and written again when its pin
moves.

## Landing

Work lands on main only through sluice: work on a worktree branch and
`sluice submit main`. Never push to main. sluice's gate on every branch
requires `check-static`, each project's format, lint and typecheck, and
`check-openspec`, the specs and the open changes:
`devenv shell -- moon run ':#check-static' ':#check-openspec'`. Both run
only in the pool `forge`, on GitHub's runner through this action's own
release, so each merge proves the action, and `sluice exec main` leaves
them out: run them by the command above. `sluice.yml` and `sluice-pr.yml`
are what `sluice init actions --force` writes from `.config/sluice.toml`,
whose `[pools.forge]` names the release in `action`. A broken release
named there stops this repository's own merges, so it takes a new one
only after another repository has had a signed run with it. A check
that reads the network is in the live tier, tagged `check-live`, which you run by hand
and no gate requires: `devenv shell -- moon run ':#check-live'`. Run every
repository tool through the shell, `devenv shell -- <command>`.

## Commits

Stage by pathspec and commit the paths you wrote: `git add <paths>`, then
`git commit -m "<subject>" -- <paths>`. Never `-a`, never `add .`.
Conventional Commits subjects, scope the part of the tree touched.
