// The checks action's main step, through the seam (claimed-run;
// pool-setup). Every refusal comes before the first download, file or
// process: the event, the inputs, both pins and the runner's machine, in
// that order, then what the runner gives the step. Then the run's folder,
// the token's mask, the pinned sluice and the action's own clone; `sluice
// job setup` and each setup it names, or proto where it names none (see
// unnamedSetup); and `sluice job run`, on the run's
// own machine where a runner GitHub hosts it, with the step's signals
// passed on. Its checkout reaches the job's later steps as the output
// checkout and SLUICE_CHECKOUT, whatever sluice's exit. The post step
// releases it, keeps the report and removes the folder, from what this
// step saves to the state as it goes.

import { accept, type Checked, refuse } from "./checked.ts";
import { authorization, clone, clonePlan, isCommit, readRepository } from "./clone.ts";
import { type ChecksEvent, readChecksEvent } from "./event.ts";
import { checkRunner, makeRunFolder, saveState, stateNames } from "./folder.ts";
import { readChecksInputs } from "./inputs.ts";
import { installSluice } from "./install.ts";
import { machineFor } from "./machine.ts";
import { readRelease, releaseFile } from "./release.ts";
import { installSetups } from "./setup.ts";
import { readSetups, setupsFile } from "./setups.ts";
import { ownMachine, readSetupAnswer, runArgs, setupArgs, type Target } from "./sluice.ts";
import type { Ran, System } from "./system.ts";
import { programVariables } from "./variables.ts";
import { error, fileCommand, masks } from "./workflow.ts";

/** The artifact the post step keeps the run's report as. */
export function reportArtifact(target: Target): string {
  return target.kind === "claim" ? "sluice-run" : `sluice-run-${target.system}`;
}

/** What sluice said last: the last few lines of its standard error, or of its output where it wrote none there. */
export function lastWords(ran: Ran): string {
  const lines = (text: string) => text.split(/\r?\n/).filter((line) => line.trim() !== "");
  const said = lines(ran.stderr).length > 0 ? lines(ran.stderr) : lines(ran.stdout);
  return said.slice(-3).join("\n");
}

/** The runner's files each step command writes to, refused where the runner gives none. */
function runnerFiles(env: Readonly<Record<string, string>>): Checked<undefined> {
  const runner = checkRunner(env);
  if (!runner.ok) return runner;
  for (const [name, what] of [
    ["GITHUB_OUTPUT", "the step's outputs"],
    ["GITHUB_ENV", "the job's variables"],
    ["GITHUB_PATH", "the job's PATH"],
  ] as const) {
    if ((env[name] ?? "") === "")
      return refuse(`the runner gives no ${name}, the file ${what} go in`);
  }
  return accept(undefined);
}

function targetOf(event: ChecksEvent, system: string | undefined): Target {
  return event.kind === "dispatch"
    ? { kind: "claim", claim: event.claim, branch: event.branch }
    : { kind: "head", head: event.head, branch: event.base, system: system ?? "" };
}

/** Runs the checks action's main step, and answers its exit code. */
export async function checksRun(system: System): Promise<number> {
  const fail = (words: string) => {
    system.print(error(words));
    return 1;
  };
  const env = system.environment();

  // Every refusal, in its order, before the first act.
  const eventPath = env.GITHUB_EVENT_PATH ?? "";
  const event = readChecksEvent(
    env.GITHUB_EVENT_NAME,
    eventPath === "" ? undefined : await system.readText(eventPath),
  );
  if (!event.ok) return fail(event.words);
  const inputs = readChecksInputs(env, event.value);
  if (!inputs.ok) return fail(inputs.words);
  const release = readRelease(await system.readText(releaseFile));
  if (!release.ok) return fail(release.words);
  const pins = readSetups(await system.readText(setupsFile));
  if (!pins.ok) return fail(pins.words);
  const machine = machineFor(env.RUNNER_OS, env.RUNNER_ARCH);
  if (!machine.ok) return fail(machine.words);
  const runner = runnerFiles(env);
  if (!runner.ok) return fail(runner.words);
  const repository = readRepository(env);
  if (!repository.ok) return fail(repository.words);
  const sha = env.GITHUB_SHA ?? "";
  if (event.value.kind === "dispatch" && !isCommit(sha)) {
    return fail(`the runner's GITHUB_SHA is not a commit: ${JSON.stringify(sha)}`);
  }
  const target = targetOf(event.value, inputs.value.system);
  const own = ownMachine(env);

  const made = await makeRunFolder(system);
  if (!made.ok) return fail(made.words);
  const folder = made.value;
  await saveState(system, stateNames.artifact, reportArtifact(target));
  await saveState(system, stateNames.ownMachine, String(own));
  for (const line of [
    ...masks(inputs.value.token),
    ...masks(authorization(inputs.value.token).slice("AUTHORIZATION: basic ".length)),
  ]) {
    system.print(line);
  }

  const plain = programVariables(env);
  const sluice = await installSluice(system, release.value, machine.value, folder.root, plain);
  if (!sluice.ok) return fail(sluice.words);
  await saveState(system, stateNames.sluice, sluice.value);
  const head = event.value.kind === "pull_request" ? event.value.head : undefined;
  const cloned = await clone(
    system,
    repository.value,
    inputs.value.token,
    folder.clone,
    clonePlan(env.GITHUB_EVENT_NAME ?? "", sha, head),
    plain,
  );
  if (!cloned.ok) return fail(cloned.words);

  const withSluice = programVariables(env, { bin: folder.bin });
  const setupCommand = setupArgs(target);
  system.print(`sluice ${setupCommand.join(" ")}`);
  const asked = await system.run(sluice.value, setupCommand, {
    env: withSluice,
    cwd: folder.clone,
  });
  const setup = readSetupAnswer(asked);
  if (!setup.ok) return fail(setup.words);
  const proto = await installSetups(
    system,
    setup.value.setup,
    pins.value,
    machine.value,
    folder.proto,
    plain,
  );
  if (!proto.ok) return fail(proto.words);
  if (proto.value !== undefined) await saveState(system, stateNames.proto, "true");

  const runCommand = runArgs(target, folder.out, folder.checkout, own);
  system.print(`sluice ${runCommand.join(" ")}`);
  const ran = await system.run(sluice.value, runCommand, {
    env: programVariables(env, {
      bin: folder.bin,
      ...(proto.value === undefined ? {} : { proto: proto.value }),
    }),
    cwd: folder.clone,
    stream: true,
  });

  const checkout = ((await system.readText(folder.checkout)) ?? "").split(/\r?\n/)[0] ?? "";
  if (checkout !== "") {
    await system.appendFile(env.GITHUB_OUTPUT ?? "", fileCommand("checkout", checkout));
    await system.appendFile(env.GITHUB_ENV ?? "", fileCommand("SLUICE_CHECKOUT", checkout));
  }
  if (ran.code !== 0) {
    const words = lastWords(ran);
    return fail(`sluice job run exited ${ran.code}${words === "" ? "" : `: ${words}`}`);
  }
  return 0;
}
