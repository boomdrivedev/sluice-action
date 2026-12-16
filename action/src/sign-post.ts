// The sign action's post step, which sign/action.yml names as runs.post:
// the runner runs it after the job, whatever its outcome, and it removes
// the sign action's folder where the main step left it.

import { runStep } from "./entry.ts";
import { removeRunFolder } from "./folder.ts";

await runStep(async (system) => {
  await removeRunFolder(system);
  return 0;
});
