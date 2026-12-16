// The checks action's main step, which action.yml names as runs.main: the
// run of a pool's claimed run, or of a pull request's head, on the
// runner's own system.

import { checksRun } from "./checks-run.ts";
import { runStep } from "./entry.ts";

await runStep(checksRun);
