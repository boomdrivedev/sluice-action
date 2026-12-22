// The checks action's post step, which the runner runs after every other
// step of the job, whatever they came to (checkout-release). From what the
// main step saved to the state, it releases the checkout `sluice job run`
// kept, in the clone and with the variables the run had, its setups'
// folders and PROTO_HOME among them, whatever the job's later steps left
// in PROTO_HOME and PATH, and with the same --own-machine
// (a-pools-job-releases-its-checkout-before-it-ends). It keeps the run's
// report as an artifact of the workflow run for the sign job. Whatever
// came before, it then removes the run's folder, and /nix where the main
// step installed Nix, and saves no cache. It fails where the release, the
// keeping or the removal of /nix failed.

import { keepArtifact } from "./artifact.ts";
import { type RunState, readRunState } from "./folder.ts";
import { exited } from "./install.ts";
import { nixFolder } from "./setup.ts";
import { releaseArgs } from "./sluice.ts";
import type { System } from "./system.ts";
import { programVariables } from "./variables.ts";
import { error } from "./workflow.ts";
import { zipFolder } from "./zip.ts";

/** Releases the run's checkout and keeps its report, and answers what failed. */
async function releaseAndKeep(
  system: System,
  state: RunState,
  sluice: string,
): Promise<readonly string[]> {
  const { folder } = state;
  const failures: string[] = [];
  // Whatever the run came to: where it named no checkout, sluice job
  // release finds no file and answers 0.
  const command = releaseArgs(folder.checkout, folder.out, state.ownMachine);
  system.print(`sluice ${command.join(" ")}`);
  const released = await system.run(sluice, command, {
    env: programVariables(system.environment(), { bin: folder.bin, ...state.setup }),
    cwd: folder.clone,
    stream: true,
  });
  if (released.code !== 0) failures.push(exited("sluice job release", released));

  const name = state.artifact ?? "sluice-run";
  const zip = await zipFolder(system, folder.out);
  if (zip === undefined) {
    system.print(`the run kept no report, so sluice-action keeps no artifact ${name}`);
  } else {
    const kept = await keepArtifact(system, name, zip);
    if (kept.ok) system.print(`sluice-action keeps the run's report as the artifact ${name}`);
    else failures.push(kept.words);
  }
  return failures;
}

/** Removes the /nix that the run's installer made, with sudo as the installer made it, and answers what failed. */
export async function removeNix(system: System): Promise<readonly string[]> {
  const removed = await system.run("sudo", ["rm", "-rf", nixFolder], {
    env: programVariables(system.environment()),
  });
  return removed.code === 0
    ? []
    : [exited(`the removal of ${nixFolder}, the Nix that sluice-action installed,`, removed)];
}

/** Runs the checks action's post step, and answers its exit code. */
export async function checksPost(system: System): Promise<number> {
  const read = readRunState(system.environment());
  if (!read.ok) {
    system.print(error(read.words));
    return 1;
  }
  const state = read.value;
  if (state === undefined) return 0;
  const failures: string[] = [];
  try {
    if (state.sluice === undefined) {
      system.print("sluice-action installed no sluice, so it releases nothing and keeps no report");
    } else {
      failures.push(...(await releaseAndKeep(system, state, state.sluice)));
    }
  } finally {
    try {
      await system.removeFolder(state.folder.root);
    } finally {
      if (state.nix) failures.push(...(await removeNix(system)));
    }
  }
  for (const words of failures) system.print(error(words));
  return failures.length === 0 ? 0 : 1;
}
