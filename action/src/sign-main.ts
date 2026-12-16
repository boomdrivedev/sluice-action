// The sign action's main step, which sign/action.yml names as runs.main:
// the signature of a dispatch's claimed run, or of each system's run of a
// pull request's head, with the workflow's own identity.

import { runStep } from "./entry.ts";
import { signRun } from "./sign-run.ts";

await runStep(signRun);
