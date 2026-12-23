// How each entry runs its step on the runner's own system: an exception
// is the step's failure, said as an ::error:: like any other, and the
// step exits with what the step answered.

import { thrownWords } from "./checked.ts";
import { NodeSystem } from "./node-system.ts";
import type { System } from "./system.ts";
import { error } from "./workflow.ts";

export async function runStep(step: (system: System) => Promise<number>): Promise<void> {
  const system = new NodeSystem();
  try {
    process.exitCode = await step(system);
  } catch (thrown) {
    system.print(error(thrownWords(thrown)));
    process.exitCode = 1;
  }
}
