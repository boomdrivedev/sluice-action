// The checks action's post step, which the runner runs after every other
// step of the job, whatever they came to (checkout-release). From what the
// main step saved to the state, it releases the checkout `sluice job run`
// kept, in the clone and with the variables the run had and the same
// --own-machine (a-pools-job-releases-its-checkout-before-it-ends), keeps
// the run's report as an artifact of the workflow run for the sign job,
// and then fails where the release or the keeping failed. It removes the
// run's folder whatever came before, and saves no cache.

import { keepArtifact } from "./artifact.ts";
import { readRunState } from "./folder.ts";
import { exited } from "./install.ts";
import { releaseArgs } from "./sluice.ts";
import type { System } from "./system.ts";
import { programVariables } from "./variables.ts";
import { error } from "./workflow.ts";
import { zipFolder } from "./zip.ts";

/** Runs the checks action's post step, and answers its exit code. */
export async function checksPost(system: System): Promise<number> {
  const env = system.environment();
  const read = readRunState(env);
  if (!read.ok) {
    system.print(error(read.words));
    return 1;
  }
  const state = read.value;
  if (state === undefined) return 0;
  const { folder } = state;
  const failures: string[] = [];
  try {
    if (state.sluice === undefined) {
      system.print("sluice-action installed no sluice, so it releases nothing and keeps no report");
      return 0;
    }
    if ((await system.readText(folder.checkout)) === undefined) {
      system.print("sluice job run named no checkout, so none is released");
    } else {
      const command = releaseArgs(folder.checkout, folder.out, state.ownMachine);
      system.print(`sluice ${command.join(" ")}`);
      const released = await system.run(state.sluice, command, {
        env: programVariables(env, { bin: folder.bin }),
        cwd: folder.clone,
        stream: true,
      });
      if (released.code !== 0) failures.push(exited("sluice job release", released));
    }

    const name = state.artifact ?? "sluice-run";
    const zip = await zipFolder(system, folder.out);
    if (zip === undefined) {
      system.print(`the run kept no report, so sluice-action keeps no artifact ${name}`);
    } else {
      const kept = await keepArtifact(system, name, zip);
      if (kept.ok) system.print(`sluice-action keeps the run's report as the artifact ${name}`);
      else failures.push(kept.words);
    }
  } finally {
    await system.removeFolder(folder.root);
  }
  for (const words of failures) system.print(error(words));
  return failures.length === 0 ? 0 : 1;
}
