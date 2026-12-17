# Tasks

Every command runs from the place's root through the shell, `devenv
shell -- <command>`. The commit names the claims that bind what it
touches.

## 1. The pin

- [x] 1.1 In `action/setups.json`, pin proto 0.64.2 with the SHA-256 of `proto_cli-x86_64-unknown-linux-gnu.tar.xz`, `proto_cli-aarch64-unknown-linux-gnu.tar.xz` and `proto_cli-aarch64-apple-darwin.tar.xz` from the release's `sha256.sum`, each checked against the downloaded archive (design.md, decisions 1 and 2). Check that `devenv shell -- moon run action:lint` passes.

## 2. The live check

- [x] 2.1 Write `action/scripts/live-rust.ts` and the task `action:live-rust`, tagged `check-live`, never cached and never run in CI (design.md, decisions 3 to 5). Name `check-live` in `.moon/workspace.yml` and `CLAUDE.md`. Check that `devenv shell -- moon run action:live-rust` fails on proto 0.63.1, naming the toolchain with no rustc, and passes on proto 0.64.2.

## 3. The tests

- [x] 3.1 In `action/src/setups.test.ts`, test that the tree pins proto 0.64.2 with its three digests. In `action/src/setup.test.ts`, test that on each machine the tree's pin downloads that machine's archive of proto 0.64.2, and refuses other bytes naming the pin's digest for it, before any write, extraction or runner file. Move `action/src/setup.test.ts`'s and `action/src/checks-run.test.ts`'s pins to 0.64.2. Check that `devenv shell -- moon run action:test` passes.

## 4. The words

- [x] 4.1 Run `devenv shell -- openspec validate --all --strict` and `devenv shell -- moon run ':#check-static'`. No claim is proposed to Boom (design.md, decision 6).
