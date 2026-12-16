// How each entry runs its step on the runner's own system: an exception
// is the step's failure, said as an ::error:: like any other, and the
// step exits with what the step answered.

import { NodeSystem } from "./node-system.ts";
import type { System } from "./system.ts";
import { error } from "./workflow.ts";

export async function runStep(step: (system: System) => Promise<number>): Promise<void> {
  const system = new NodeSystem();
  try {
    process.exitCode = await step(system);
  } catch (thrown) {
    system.print(
      error(`sluice-action failed: ${thrown instanceof Error ? thrown.message : String(thrown)}`),
    );
    process.exitCode = 1;
  }
}
