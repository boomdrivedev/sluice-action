// The checks action's post step, which action.yml names as runs.post: the
// runner runs it after every other step of the job, whatever they came
// to, and it releases the checkout, keeps the run's report and removes
// the run's folder.

import { checksPost } from "./checks-post.ts";
import { runStep } from "./entry.ts";

await runStep(checksPost);
