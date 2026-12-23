# Tasks

Every command runs from the place's root through the shell, as written.
Each task's check is one test by name or one search of a file, run
directly: moon's `action:test` runs the whole unit layer, which no one
task needs. `node --test` passes where no test has the name, so a check
passes only where its output counts at least one test passed.

## 1. The hand-over

- [x] 1.1 In `action/src/folder.ts`, write the hand-over of a failed setup (design.md, decisions 2 and 3): the out folder with mode 0700, then `step` with `setup`, then `why` with `could not start: ` and the words, each with mode 0600 and no newline added. In `action/src/folder.test.ts`, add the test "a failed setup is handed over as its step and then its why", which holds both texts, both modes and the order of the writes, with words of two lines. Check: `devenv shell -- node --test --test-name-pattern "a failed setup is handed over as its step and then its why" action/src/folder.test.ts`.
- [x] 1.2 In `action/src/checks-run.ts`, make the setup one phase whose one failure is printed and then handed over, and have the comment at the head of the file say so (design.md, decision 1). In `action/src/checks-run.test.ts`, add the test "a setup that fails hands over its step and the words of the step's error", over a `sluice job setup` that exits 1, an answer with no setup, an archive with another digest and a setup that the action cannot install, for a dispatch and for a pull request's head. Each finds `why` equal to `could not start: ` and the words of `::error::`, `step` equal to `setup`, an exit of 1 and no `sluice job run`. Check: `devenv shell -- node --test --test-name-pattern "a setup that fails hands over its step and the words of the step's error" action/src/checks-run.test.ts`.
- [x] 1.3 In `action/src/checks-run.ts`, turn an exception of the setup's phase into its words, so it is handed over too (design.md, decision 1). In `action/src/checks-run.test.ts`, add the test "a setup that stops on an error of the runner hands over the error's words", whose `tar` of proto's archive throws "ENOSPC: no space left on device". Check: `devenv shell -- node --test --test-name-pattern "a setup that stops on an error of the runner hands over the error's words" action/src/checks-run.test.ts`.
- [x] 1.4 In `action/src/checks-run.test.ts`, add the test "a failure outside the setup hands over nothing of the action's", over a `git fetch` that exits 128, which leaves no file under the out folder, and a `sluice job run` that writes its own `why` and exits 3, which leaves that `why` as it was and no `step`. Check: `devenv shell -- node --test --test-name-pattern "a failure outside the setup hands over nothing of the action's" action/src/checks-run.test.ts`.

## 2. What the workflow run holds

- [ ] 2.1 In `action/src/checks-post.test.ts`, add the test "a failed setup's step and why are kept as sluice-run", after a main step that saved `folder`, `sluice`, `artifact` and `own_machine` and left `step` and `why` in the out folder: the artifact `sluice-run` holds the two files, and the post step answers 0. Check: `devenv shell -- node --test --test-name-pattern "a failed setup's step and why are kept as sluice-run" action/src/checks-post.test.ts`.
- [ ] 2.2 In `README.md`, say under "Setups" that a setup that fails, or a `sluice job setup` that fails, leaves `why` and `step` in the run's artifact, so sluice reads the run as one that could not start and blames nobody. In the table of "The artifacts", say that `sluice-run` and `sluice-run-<system>` hold those two files where the setup failed. No moon task reads these words. Check: `test "$(grep -c 'could not start' README.md)" -ge 2 && grep -n '^| .sluice-run. .*why.*step' README.md`.
