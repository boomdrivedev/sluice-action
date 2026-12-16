# Verify: sluice-action-runs-a-claimed-run-and-signs-it

The change is not archived. The checks fail on `action:lint`, and four
requirements of its specs are met in part. Every task is done, and the
change passes `openspec validate --strict`.

## The checks

`sluice exec bolt/sluice-action-runs-and-signs-a-pools-run`, run once on
`change/sluice-action-runs-a-claimed-run-and-signs-it` at `158ec9f`
against the bolt at `ccda5c9`, ran 6 tasks: 5 passed and 1 failed.

| Task | Outcome |
|---|---|
| `root:lint` | passed |
| `root:format` | passed, 75 files, 0 changed |
| `action:install` | passed |
| `action:release` | passed |
| `action:typecheck` | passed |
| `action:lint` | **failed**: Biome found 2 errors and 2 warnings |

`action:lint`'s errors, each `lint/correctness/noEmptyCharacterClassInRegex`
("The regular expression includes this negated empty character class"):

- `action/src/sigstore.ts:179`: `.replace(/-----END CERTIFICATE-----[^]*$/, "")`
- `action/src/checks-run.test.ts:134`: `/^(\w+)<<(.+)\n([^]*?)\n\2$/gm`

Its warnings, each `lint/suspicious/noTemplateCurlyInString` ("Unexpected
template string placeholder"), do not fail the task:

- `action/src/metadata.test.ts:99`: `"${{ github.token }}"`
- `action/src/metadata.test.ts:110`: `"${{ github.token }}"`

## OpenSpec

- `openspec instructions apply --change sluice-action-runs-a-claimed-run-and-signs-it --json`:
  state `all_done`, all 32 tasks done.
- `openspec validate sluice-action-runs-a-claimed-run-and-signs-it --strict`:
  "Change 'sluice-action-runs-a-claimed-run-and-signs-it' is valid".

## The specs against the work

Each requirement and scenario of the six specs was read against
`action/src`, `action/scripts`, `action.yml`, `sign/action.yml` and
`README.md`. Of the 49 requirements, 45 are met in full, and 4 are met in
part. Each of the 77 scenarios is met.

| Spec | Requirements | Met | Met in part |
|---|---|---|---|
| claimed-run | 10 | 10 | 0 |
| checkout-release | 6 | 5 | 1 |
| pool-setup | 8 | 7 | 1 |
| sluice-install | 9 | 8 | 1 |
| run-signing | 10 | 10 | 0 |
| marketplace-action | 6 | 6 | 0 |

### Met in part

1. **checkout-release, "The post step releases the checkout after every
   other step": the release is skipped where no checkout file exists.**
   The spec: the post step "SHALL run `sluice job release --checkout
   <file> --out <dir>` … whatever the run and those steps came to", and
   design.md gives `job release` "0 where the file does not exist".
   `action/src/checks-post.ts:36-38` runs no release where the file is
   missing, and `action/src/checks-post.test.ts:162-165` expects no
   release there.

2. **checkout-release, the same requirement: the release does not run
   "with the same variables" as the run.** `sluice job run` is given
   proto's `PROTO_HOME` and folders (`action/src/checks-run.ts:144-147`),
   as design.md decision 8 says of `job run` and `job release`. The post
   step gives `sluice job release` `programVariables(env, { bin })` alone
   (`action/src/checks-post.ts:42`), so proto reaches it only through
   what `$GITHUB_ENV` and `$GITHUB_PATH` hold after the repository's own
   steps, which may have changed them. The state does not keep whether
   proto was installed. `action/src/checks-post.test.ts:28-29` puts
   proto's variables in the post step's environment, so the test does not
   see this.

3. **pool-setup, "A setup that sluice cannot name fails the step": a
   malformed answer does not name the exit code and standard error.** The
   spec: where `sluice job setup` "exits other than 0, or prints no
   answer of that form, the action SHALL fail the step naming the
   command, its exit code and its standard error". An exit other than 0
   is refused so. An exit 0 with an answer of another form
   (`action/src/sluice.ts:96-114`) names the command and its standard
   output, but neither its exit code nor its standard error.

4. **sluice-install, "The gate holds the pin": the gate names only the
   first fault of `action/release.json`.** The spec: the task "SHALL
   fail, naming each finding". `pinFindings`
   (`action/scripts/pin-rules.ts:75`) pushes the one refusal that
   `readRelease` gives, and `readRelease` stops at its first fault
   (`action/src/release.ts:78-94`), though `pinFindings`'s own comment
   says "one finding per fault". `{"sluice":"latest","assets":{}}` gives
   the form of `sluice` alone, and not the three missing digests.

### Notes that bind no requirement

- `action/src/sign-run.ts:189-193` makes the run's folder outside its
  `try/finally`: where `mkdtemp` succeeds and the append of
  `STATE_folder` to `$GITHUB_STATE` throws, neither step removes the
  folder. The runner empties `RUNNER_TEMP` between jobs.
- A check that `sluice job run` runs is given the paths `GITHUB_STATE`,
  `GITHUB_ENV` and `GITHUB_OUTPUT` (`action/src/variables.ts:52-54`), so
  it can append `STATE_sluice`, `STATE_artifact` or `STATE_own_machine`
  for the post step to read. The spec names `STATE_*` variables, not the
  state file, and a check runs as the runner's own user, which can read
  the action's environment in `/proc` on Linux. The signature's trust
  rests on the sign job, which runs none of the combination's code.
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

Not archived. The apply stage fixes `action:lint`'s two errors and the
four requirements met in part, then the change is verified again.
