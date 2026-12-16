import assert from "node:assert/strict";
import { test } from "node:test";
import type { ChecksEvent } from "./event.ts";
import { readChecksInputs } from "./inputs.ts";
import { table } from "./table.ts";

const dispatch: ChecksEvent = { kind: "dispatch", claim: "pool/github/4", branch: "main" };
const pullRequest: ChecksEvent = {
  kind: "pull_request",
  head: "4f2c9e1".padEnd(40, "0"),
  base: "main",
};

test("a dispatch's step takes no system, and the job's token", () => {
  assert.deepEqual(readChecksInputs({ INPUT_SYSTEM: "", INPUT_TOKEN: "ghs_ab" }, dispatch), {
    ok: true,
    value: { token: "ghs_ab", system: undefined },
  });
});

test("a pull request's step takes its system", () => {
  assert.deepEqual(
    readChecksInputs({ INPUT_SYSTEM: "linux-x64", INPUT_TOKEN: "ghs_ab" }, pullRequest),
    { ok: true, value: { token: "ghs_ab", system: "linux-x64" } },
  );
});

// Each case is the event the step runs, and the step's environment, as the
// runner gives it.
interface InputsCase {
  readonly event: "dispatch" | "pull_request";
  readonly env: Record<string, string>;
}

test("the checks action's inputs' table of wrong cases", (t) => {
  for (const each of table("checks-inputs")) {
    const { event, env } = JSON.parse(each.text) as InputsCase;
    const answer = readChecksInputs(env, event === "dispatch" ? dispatch : pullRequest);
    assert.equal(answer.ok, false, each.name);
    assert.doesNotMatch(JSON.stringify(answer), /ghs_ab/);
    t.assert.snapshot({ case: each.name, answer });
  }
});
