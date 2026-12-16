# Verify: sluice-action-runs-a-claimed-run-and-signs-it

The change is verified and archived. The checks pass, every task is
done, the change passes `openspec validate --strict`, and each
requirement and scenario of its six specs is met by the work at
`1663cab`.

## The checks

`sluice exec bolt/sluice-action-runs-and-signs-a-pools-run`, run once on
`change/sluice-action-runs-a-claimed-run-and-signs-it` at `1663cab`
against the bolt at `ccda5c9`, ran 6 tasks, and all passed.

| Task | Outcome |
|---|---|
| `root:lint` | passed (replayed) |
| `root:format` | passed, 75 files, 0 changed |
| `action:install` | passed |
| `action:lint` | passed: "Checked 60 files … No fixes applied", no error and no warning |
| `action:release` | passed |
| `action:typecheck` | passed |

`action:test` is not among the checks that `sluice exec` names for this
head, so this verify ran it not.

## OpenSpec

- `openspec instructions apply --change sluice-action-runs-a-claimed-run-and-signs-it --json`:
  state `all_done`, all 37 tasks done.
- `openspec validate sluice-action-runs-a-claimed-run-and-signs-it --strict`:
  "Change 'sluice-action-runs-a-claimed-run-and-signs-it' is valid".

## The specs against the work

Each requirement and scenario of the six specs was read against
`action/src`, `action/scripts`, `action.yml`, `sign/action.yml` and
`README.md`. All 49 requirements and all 77 scenarios are met.

| Spec | Requirements | Scenarios | Met |
|---|---|---|---|
| claimed-run | 10 | 15 | all |
| checkout-release | 6 | 10 | all |
| pool-setup | 8 | 13 | all |
| sluice-install | 9 | 17 | all |
| run-signing | 10 | 16 | all |
| marketplace-action | 6 | 6 | all |

The requirements that tasks 1.5, 3.5, 6.5, 7.5 and 7.6 touch were read
line by line:

- **checkout-release, "The post step releases the checkout after every
  other step".** `action/src/checks-post.ts` runs `sluice job release`
  wherever the state names an installed sluice, whether or not the
  checkout file exists, since the release answers 0 where it does not
  (design.md, Context). It runs in the clone with `programVariables(env,
  { bin, proto })`, where `proto` is the run's proto home once
  `action/src/checks-run.ts` saved `STATE_proto` as `true` after
  installing it; `PROTO_HOME` and proto's folders before `PATH` are then
  the run's, whatever the repository's own steps left in the job's
  variables. `action/src/checks-post.test.ts` tests a release after a
  step pointed `PROTO_HOME` and `PATH` at another proto, a release after
  a run that installed no setup, and a run that kept nothing, which is
  still released.
- **claimed-run, "A run that kept no report fails the step".** Its
  scenario's "the post step still releases and keeps what the run left"
  holds by the same code.
- **pool-setup, "A setup that sluice cannot name fails the step".**
  `readSetupAnswer` (`action/src/sluice.ts:95-100`) refuses an exit 0
  whose answer is of another form naming `sluice job setup`, its exit
  code, why the answer is refused, what it printed and its standard
  error. The case `an-answer-with-words-on-standard-error` holds it in
  the table's snapshots.
- **sluice-install, "The gate holds the pin".** `releaseFaults`
  (`action/src/release.ts`) names every fault of `action/release.json`
  in the order `readRelease` reads it, and `readRelease` refuses with
  the first, so each action's refusal is as before. `pinFindings`
  (`action/scripts/pin-rules.ts`) gives every fault, then each archive
  that is no archive of sluice's. The case
  `a-pin-of-latest-with-no-digest-and-a-stray-archive` names the form of
  `sluice`, the three missing digests and the stray archive.
- **run-signing, "Each statement is signed keylessly with the
  workflow's identity".** `derOf` (`action/src/sigstore.ts:179`) writes
  the class `[\s\S]`, which matches what `[^]` matched.

The code of every other requirement is unchanged since `158ec9f`, whose
read found each met.

### Notes that bind no requirement

- `action/src/checks-post.ts` runs the release with the clone as its
  working folder wherever sluice is installed. Where the main step's
  `git init` failed, no clone exists, the release cannot start, and the
  post step fails a second time naming `sluice job release` and 127.
  The job has already failed on the main step's own words.
- `action/src/sign-run.ts:189-193` makes the run's folder outside its
  `try/finally`: where `mkdtemp` succeeds and the append of
  `STATE_folder` to `$GITHUB_STATE` throws, neither step removes the
  folder. The runner empties `RUNNER_TEMP` between jobs.
- A check that `sluice job run` runs is given the paths `GITHUB_STATE`,
  `GITHUB_ENV` and `GITHUB_OUTPUT` (`action/src/variables.ts`), so it can
  append `STATE_sluice`, `STATE_artifact`, `STATE_own_machine` or
  `STATE_proto` for the post step to read. The spec names `STATE_*`
  variables, not the state file, and a check runs as the runner's own
  user. The signature's trust rests on the sign job, which runs none of
  the combination's code.
- Some scenarios are tested at the parser or helper alone: a bad
  `action/setups.json` or `action/release.json` leaving nothing
  downloaded, written or run at the action's level; `action/scripts/pin.ts`
  itself; another `sluice` on the runner's `PATH`; a sign job's clone
  holding `.prototools` and `devenv.nix`; the signing key in a program's
  arguments or variables; and `action/src/sign-post.ts`.
- The README's two workflows are the same as `sluice.yml` and
  `sluice-pr.yml` under `crates/sluice/src/profiles/github/workflows/` at
  sluice's `a70d071`.

## Outcome

Archived with `openspec archive sluice-action-runs-a-claimed-run-and-signs-it --yes`,
which writes the six specs under `openspec/specs/`.
