# Tasks

Every command runs from the place's root through the shell, `devenv
shell -- <command>`. The commit names the claims that bind what it
touches, and the claim it departs from.

## 1. The default

- [x] 1.1 In `action/src/setup.ts`, make `installSetups` install proto where the answer names no setup, after its refusal of an unknown setup and before any download, printing `sluice job setup names no setup, so sluice-action installs proto`. Its comment names `a-pool-names-the-setup-of-its-machines@0f8ba9b0548e`, point 4, and `a-tool-runs-in-a-workflow-only-as-one-step-of-its-own-action@f003ba29d660`, the person's choice of 2026-12-17, and the commit that removes it (design.md, decisions 1 to 4). Change `action/src/checks-run.ts`'s comment to say so. Check that `devenv shell -- moon run action:lint action:typecheck` passes.

## 2. The tests

- [x] 2.1 In `action/src/setup.test.ts`, test that an empty list installs proto from the pinned digest, gives the job `PROTO_HOME` and proto's folders and says so in the log, and that an empty list whose archive's digest differs from the pin is refused naming both digests, with nothing extracted and nothing written to the runner's files. Check that `devenv shell -- moon run action:test` passes.
- [x] 2.2 In `action/src/checks-run.test.ts`, test a dispatch whose answer names no setup: proto's pinned archive is downloaded after sluice's, `sluice job run` runs with the run's `PROTO_HOME` and proto's folders, and the state names proto for the post step's release. Keep the dispatch whose answer names proto as it is. Give the pull request's test the answer `["proto"]`. Test that an answer sluice refuses, an exit of 1 and an answer with no `setup`, downloads nothing but sluice and runs no `sluice job run`. Check that `devenv shell -- moon run action:test` passes.

## 3. The words

- [x] 3.1 In `README.md`, say in the checks action's order and under Setups that a pool that names no setup gets proto, until the commit that takes sluice's next release removes it. Check that `devenv shell -- moon run root:format` passes.
- [x] 3.2 Run `devenv shell -- openspec validate --all --strict`, and `devenv shell -- moon run ':#check-static'`. No claim is proposed to Boom: the default guides no other work (design.md, decision 4).
