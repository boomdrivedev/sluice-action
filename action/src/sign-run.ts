// The sign action's main step, through the seam (run-signing). It runs
// none of the combination's code and holds no key but one of its own for
// each statement (a-launched-run-runs-in-one-job-and-is-signed-in-another):
// every refusal comes before the first act, the event, the identity token
// request, the input, the pin and the runner's machine, in that order;
// then, for a head, a fork's head signed by nothing, and the head's base
// read from GitHub's list of its commit's pull requests (pulls.ts), both
// from GitHub's own data and never from an artifact; then the folder, the
// token's mask, the pinned sluice and the clone with the head fetched;
// then each run's report, downloaded from the workflow run's artifacts;
// `sluice job sign` for each, which keeps only the keys the tree bears
// out; and each statement that names a key signed keylessly and left on
// the workflow run as sluice-signed, or sluice-signed-<system> for a head.
// It writes no record and pushes nothing
// (the-leading-host-records-a-pools-signed-result), and removes its folder
// whatever came before.

import { join } from "node:path";
import { type Api, apiOf, downloadArtifact, findArtifacts, keepArtifact } from "./artifact.ts";
import { accept, type Checked, refuse } from "./checked.ts";
import {
  authorization,
  clone,
  clonePlan,
  isCommit,
  readRepository,
  sameRepository,
} from "./clone.ts";
import { eventWord, readIdentityRequest, readSignEvent, type SignEvent } from "./event.ts";
import { checkRunner, makeRunFolder, type RunFolder } from "./folder.ts";
import { readToken } from "./inputs.ts";
import { exited, installSluice } from "./install.ts";
import { machineFor } from "./machine.ts";
import { readBase } from "./pulls.ts";
import { readRelease, releaseFile } from "./release.ts";
import { instanceFor, readSubjects, signStatement, statementOf } from "./sigstore.ts";
import { signArgs, type Target } from "./sluice.ts";
import type { System } from "./system.ts";
import { programVariables } from "./variables.ts";
import { error, masks } from "./workflow.ts";
import { unzipInto, writeZip } from "./zip.ts";

/** The prefix of each system's report of a head, `sluice-run-<system>`. */
const headReports = "sluice-run-";

/** One run to sign: what it signs, the artifact that holds its report, and the one its signed result goes in. */
interface ToSign {
  readonly target: Target;
  /** The report's artifact; undefined where the workflow run holds none. */
  readonly report: { readonly id: number; readonly name: string } | undefined;
  readonly signed: string;
}

/** What the action signs: the event, with a head's base as GitHub's API names it. */
type Signing =
  | Extract<SignEvent, { kind: "dispatch" }>
  | (Extract<SignEvent, { kind: "workflow_run" }> & { readonly base: string });

/** Each run the event names, with its report's artifact where the workflow run holds one. */
async function runsToSign(
  system: System,
  api: Api,
  event: Signing,
  ownRun: string,
): Promise<Checked<ToSign[]>> {
  if (event.kind === "dispatch") {
    const found = await findArtifacts(system, api, ownRun, { name: "sluice-run" });
    if (!found.ok) return found;
    return accept([
      {
        target: { kind: "claim", claim: event.claim, branch: event.branch },
        report: found.value[0],
        signed: "sluice-signed",
      },
    ]);
  }
  const found = await findArtifacts(system, api, event.run, { prefix: headReports });
  if (!found.ok) return found;
  const runs: ToSign[] = [];
  for (const artifact of found.value) {
    const name = eventWord(
      artifact.name.slice(headReports.length),
      `the artifact ${artifact.name}'s system`,
    );
    if (!name.ok) return name;
    if (name.value === undefined) continue;
    runs.push({
      target: { kind: "head", head: event.head, branch: event.base, system: name.value },
      report: artifact,
      signed: `sluice-signed-${name.value}`,
    });
  }
  return accept(runs);
}

/** The words that name a run to sign. */
function named(target: Target): string {
  return target.kind === "claim"
    ? `the claimed run ${target.claim} on ${target.branch}`
    : `the head ${target.head} for ${target.branch} on ${target.system}`;
}

/** Signs one run: its report unzipped, `sluice job sign`, then the statement signed and kept. */
async function signOne(
  system: System,
  run: ToSign,
  index: number,
  folder: RunFolder,
  sluice: string,
  api: Api,
  sign: (statement: Parameters<typeof signStatement>[3]) => ReturnType<typeof signStatement>,
): Promise<Checked<undefined>> {
  const env = system.environment();
  const from = join(folder.root, `report-${index}`);
  const out = join(folder.root, `sign-${index}`);
  if (run.report === undefined) {
    system.print(
      `the workflow run holds no sluice-run: the checks job kept no report of ${named(run.target)}`,
    );
    await system.makeFolder(from, 0o700);
  } else {
    const zip = await downloadArtifact(system, api, run.report);
    if (!zip.ok) return zip;
    const unzipped = await unzipInto(system, zip.value, from);
    if (!unzipped.ok) return refuse(`the artifact ${run.report.name}: ${unzipped.words}`);
  }
  const command = signArgs(run.target, from, out);
  system.print(`sluice ${command.join(" ")}`);
  const ran = await system.run(sluice, command, {
    env: programVariables(env, { bin: folder.bin }),
    cwd: folder.clone,
    stream: true,
  });
  if (ran.code !== 0) return refuse(exited("sluice job sign", ran));

  const subjects = await system.readText(join(out, "subjects"));
  if (subjects === undefined) {
    system.print(
      `sluice job sign wrote no subject of ${named(run.target)}, so nothing of it is signed`,
    );
    return accept(undefined);
  }
  const read = readSubjects(subjects);
  if (!read.ok) return read;
  const statement = statementOf(
    read.value,
    (await system.readText(join(out, "predicate-type"))) ?? "",
    (await system.readText(join(out, "predicate.json"))) ?? "",
  );
  if (!statement.ok) return statement;
  const bundle = await sign(statement.value);
  if (!bundle.ok) return refuse(`${named(run.target)} is not signed: ${bundle.words}`);
  const zip = writeZip([
    { name: "bundle.json", bytes: new TextEncoder().encode(`${JSON.stringify(bundle.value)}\n`) },
  ]);
  const kept = await keepArtifact(system, run.signed, zip);
  if (!kept.ok) return kept;
  system.print(
    `sluice-action leaves the signed result of ${named(run.target)} as the artifact ${run.signed}`,
  );
  return accept(undefined);
}

/** Runs the sign action's main step, and answers its exit code. */
export async function signRun(system: System): Promise<number> {
  const fail = (words: string) => {
    system.print(error(words));
    return 1;
  };
  const env = system.environment();

  // Every refusal, in its order, before the first act.
  const eventPath = env.GITHUB_EVENT_PATH ?? "";
  const event = readSignEvent(
    env.GITHUB_EVENT_NAME,
    eventPath === "" ? undefined : await system.readText(eventPath),
  );
  if (!event.ok) return fail(event.words);
  const identity = readIdentityRequest(env);
  if (!identity.ok) return fail(identity.words);
  const token = readToken(env);
  if (!token.ok) return fail(token.words);
  const release = readRelease(await system.readText(releaseFile));
  if (!release.ok) return fail(release.words);
  const machine = machineFor(env.RUNNER_OS, env.RUNNER_ARCH);
  if (!machine.ok) return fail(machine.words);
  const runner = checkRunner(env);
  if (!runner.ok) return fail(runner.words);
  const repository = readRepository(env);
  if (!repository.ok) return fail(repository.words);
  const sha = env.GITHUB_SHA ?? "";
  if (!isCommit(sha))
    return fail(`the runner's GITHUB_SHA is not a commit: ${JSON.stringify(sha)}`);
  const ownRun = env.GITHUB_RUN_ID ?? "";
  if (!/^[1-9][0-9]*$/.test(ownRun)) {
    return fail(`the runner's GITHUB_RUN_ID is not a run's id: ${JSON.stringify(ownRun)}`);
  }
  const api = apiOf(env, token.value);
  let signing: Signing;
  if (event.value.kind === "workflow_run") {
    if (!sameRepository(event.value.headRepository, repository.value.repository)) {
      system.print(
        `the workflow run ${event.value.run}'s head ${event.value.head} is on ${event.value.headRepository}, a fork of ${repository.value.repository}, so sluice-action signs nothing of it`,
      );
      return 0;
    }
    const base = await readBase(system, api, event.value);
    if (!base.ok) return fail(base.words);
    signing = { ...event.value, base: base.value };
  } else {
    signing = event.value;
  }

  const made = await makeRunFolder(system);
  if (!made.ok) return fail(made.words);
  const folder = made.value;
  const failures: string[] = [];
  try {
    for (const line of [
      ...masks(token.value),
      ...masks(authorization(token.value).slice("AUTHORIZATION: basic ".length)),
    ]) {
      system.print(line);
    }
    const plain = programVariables(env);
    const sluice = await installSluice(system, release.value, machine.value, folder.root, plain);
    if (!sluice.ok) return fail(sluice.words);
    const head = event.value.kind === "workflow_run" ? event.value.head : undefined;
    const cloned = await clone(
      system,
      repository.value,
      token.value,
      folder.clone,
      clonePlan(env.GITHUB_EVENT_NAME ?? "", sha, head),
      plain,
    );
    if (!cloned.ok) return fail(cloned.words);

    const runs = await runsToSign(system, api, signing, ownRun);
    if (!runs.ok) return fail(runs.words);
    if (runs.value.length === 0) {
      system.print(
        "the triggering workflow run holds no sluice-run-<system>, so sluice-action signs nothing",
      );
    }
    const instance = instanceFor(event.value.visibility);
    const sign = (statement: Parameters<typeof signStatement>[3]) =>
      signStatement(system, identity.value, instance, statement);
    for (const [index, run] of runs.value.entries()) {
      const signed = await signOne(system, run, index + 1, folder, sluice.value, api, sign);
      if (!signed.ok) failures.push(signed.words);
    }
  } finally {
    await system.removeFolder(folder.root);
  }
  for (const words of failures) system.print(error(words));
  return failures.length === 0 ? 0 : 1;
}
