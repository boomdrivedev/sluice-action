# Tasks

Every command runs from the place's root through the shell, as written.
Each task's check is one test file or one live task, run directly: moon's
`action:test` runs the whole unit layer, which no one task needs. A test
file's check passes only where the file holds the tests that the task
names. Where a snapshot changes, write it again with
`--test-update-snapshots`, and read its diff before the check. Each commit
names the claims that bind what it touches.

## 1. The answer

- [x] 1.1 In `action/src/sluice.ts`, read each setup of `sluice job setup --json` with its `name`, `given_by` and `installs`, as design.md, decision 1, gives them. In `action/src/sluice.test.ts`, test that the answer for `["devenv", "proto"]` and the answer with no setup are read, each as the pinned sluice prints it, and that a key the action does not know is ignored. Move the cases of `action/src/cases/setup-answer/` to the new form, and add one each for a setup that is a name alone, a digest that is no SHA-256, a digest that is missing, a `url` that is `http:`, a `url` with no file name, a `store_path` outside `/nix/store`, and an archive with both a `url` and a `store_path`. Check: `devenv shell -- node --test action/src/sluice.test.ts`.
- [x] 1.2 In `action/src/machine.ts`, give each runner sluice's `os` and `arch` in place of proto's archive. In `action/src/machine.test.ts`, test each of the three. Check: `devenv shell -- node --test action/src/machine.test.ts`.

## 2. The environment

- [x] 2.1 In `action/src/variables.ts`, take the setups' folders, in the order of `PATH`, and `PROTO_HOME` in place of proto's home (design.md, decision 5). In `action/src/variables.test.ts`, hold the generated test to the run's `bin`, then the setups' folders in order, then the runner's `PATH`, and to the job's own `PROTO_HOME` where no setup gives one. Check: `devenv shell -- node --test action/src/variables.test.ts`.
- [x] 2.2 In `action/src/folder.ts`, add the run's `nix` folder, and the states `path`, `proto_home` and `nix` in place of `proto`. In `action/src/folder.test.ts`, test that the post step reads back a chain's folders in their order, and that a main step that saved only its folder installed no Nix. Check: `devenv shell -- node --test action/src/folder.test.ts`.

## 3. The installs

- [x] 3.1 In `action/src/setup.ts`, write the pass that refuses, before any download, an archive of a setup other than proto or nix, a release with no archive for the runner's system, nix or a store path on macOS, and a chain that installs Nix where `/nix` exists (design.md, decisions 2, 6 and 7). In `action/src/setup.test.ts`, replace the test "a pool that names devenv is refused, naming devenv and proto, before any download" with one test for each refusal, each finding no download. Check: `devenv shell -- node --test action/src/setup.test.ts`.
- [x] 3.2 In `action/src/setup.ts`, install proto from the answer's address and digest. In `action/src/setup.test.ts`, test proto on each of the three machines from the answer, a digest that differs naming the archive and both digests with nothing extracted, a download that answers 404, and that no proto command runs. Check: `devenv shell -- node --test action/src/setup.test.ts`.
- [x] 3.3 In `action/src/setup.ts`, install Nix as design.md, decisions 3 and 6, give it, saving the state `nix` before the installer starts. In `action/src/setup.test.ts`, test on Linux on X64 and on ARM64 the archive, the installer's arguments and its `HOME`, a digest that differs with nothing extracted or run, and an installer that fails naming its words with the state `nix` saved. Check: `devenv shell -- node --test action/src/setup.test.ts`.
- [x] 3.4 In `action/src/setup.ts`, install a store path as design.md, decision 4, gives it. In `action/src/setup.test.ts`, test devenv on Linux on X64 and on ARM64 by its path, the options that hold the substituter, its key and its signatures, that no `NIX_` variable of the runner's reaches the command, a path that Nix refuses, and a NAR whose digest differs naming the path and both digests. Check: `devenv shell -- node --test action/src/setup.test.ts`.
- [x] 3.5 In `action/src/setup.ts`, install the chain in order, each install inside the environment so far, and write `$GITHUB_ENV` and `$GITHUB_PATH` only once every setup is checked (design.md, decision 5). Remove `unnamedSetup`. In `action/src/setup.test.ts`, test `["devenv", "proto"]` (Nix, then devenv with that Nix, no proto download, `PROTO_HOME` set, no entering command run), `["nix", "proto"]` (proto's folders before Nix's), a second setup that fails leaving both runner files as they were, and no setup, which downloads and writes nothing and says so. Check: `devenv shell -- node --test action/src/setup.test.ts`.

## 4. The steps

- [x] 4.1 In `action/src/checks-run.ts`, install the answer's setups, run `sluice job run` with their environment and save it for the post step. Read no setups' pins. In `action/src/checks-run.test.ts`, test a pool that names proto, a pool that names `["devenv", "proto"]`, a pool that names none (the job's own `PATH` and `PROTO_HOME`), a setup's digest that differs with no `sluice job run`, a version that sluice does not hold, and a pull request with no `system` beside a malformed `action/release.json`. Check: `devenv shell -- node --test action/src/checks-run.test.ts`.
- [x] 4.2 In `action/src/checks-post.ts`, release with the environment that the run had, then remove the run's folder, and then `/nix` where the state `nix` is saved (design.md, decision 6). In `action/src/checks-post.test.ts`, test the release after a chain, `/nix` removed after the release and after a main step that failed in Nix's install, `/nix` left alone where the state is not saved, and a removal that fails failing the step and naming `/nix`. Check: `devenv shell -- node --test action/src/checks-post.test.ts`.

## 5. The live checks

- [ ] 5.1 Write `action/scripts/live-answer.ts`, which answers the pinned sluice's setup for a chain (design.md, decision 8). Take proto from it in `action/scripts/live-rust.ts`, and drop that script's check of the other systems' archives. Check: `devenv shell -- moon run action:live-rust`.
- [ ] 5.2 Write `action/scripts/live-devenv.ts` and the task `action:live-devenv` in `action/moon.yml`, tagged `check-live`, never cached and never run in CI (design.md, decision 8). It removes all that it wrote, its containers too. Check, on a host with a container engine: `devenv shell -- moon run action:live-devenv`.

## 6. The list goes

- [ ] 6.1 Remove `action/setups.json`, `action/src/setups.ts`, `action/src/setups.test.ts`, `action/src/setups.test.ts.snapshot` and `action/src/cases/setups/`, and `setups.json` from the inputs and comments of `action/moon.yml`. Check that nothing still imports them: `devenv shell -- moon run action:typecheck`.

## 7. The words

- [ ] 7.1 In `README.md`, write what "The checks action" and "Setups" now hold: the setups come from sluice's answer; proto, nix and devenv, and where each runs; what a chain does; that a pool that names none gets none; that `/nix` goes with the job, and that a runner that already holds one is refused. In `.moon/workspace.yml`, name `action:live-devenv` in the live tier. In `openspec/specs/pool-setup/spec.md`, write the Purpose again, which a delta cannot change: the setups and digests of sluice's answer, Nix only where the pool names it, and no cache. Check: `! grep -nE 'setups\.json|with no Nix|proto release it pins|knows one setup' README.md .moon/workspace.yml action/moon.yml && ! sed -n '/^## Purpose/,/^## Requirements/p' openspec/specs/pool-setup/spec.md | grep -nE 'no Nix|release it pins'`.
