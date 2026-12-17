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

## Specs

`openspec/specs/` changes only through an OpenSpec change: a proposal, a
delta spec, and tasks, validated with `openspec validate --strict` and
archived with `openspec archive`. Never edit a spec file directly.
OpenSpec's skills and commands under `.claude/` are tracked as the
OpenSpec `devenv.nix` pins writes them, and written again when its pin
moves.

## Landing

Work lands on main only through sluice: work on a worktree branch and
`sluice submit main`. Never push to main. sluice's gate on every branch
requires `check-static` alone, each project's format, lint and typecheck:
`devenv shell -- moon run ':#check-static'`. A check that reads the
network is in the live tier, tagged `check-live`, which you run by hand
and no gate requires: `devenv shell -- moon run ':#check-live'`. Run every
repository tool through the shell, `devenv shell -- <command>`.

## Commits

Stage by pathspec and commit the paths you wrote: `git add <paths>`, then
`git commit -m "<subject>" -- <paths>`. Never `-a`, never `add .`.
Conventional Commits subjects, scope the part of the tree touched.
