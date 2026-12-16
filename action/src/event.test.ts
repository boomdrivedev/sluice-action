import assert from "node:assert/strict";
import { test } from "node:test";
import { readChecksEvent } from "./event.ts";
import { table } from "./table.ts";

const head = "4f2c9e1".padEnd(40, "0");

test("a dispatch from the leading host is its claim on its branch", () => {
  const event = { inputs: { claim: "pool/github/4", branch: "main", system: "linux-x64" } };
  assert.deepEqual(readChecksEvent("workflow_dispatch", JSON.stringify(event)), {
    ok: true,
    value: { kind: "dispatch", claim: "pool/github/4", branch: "main" },
  });
});

test("a pull request is its head for its base branch", () => {
  const event = {
    pull_request: {
      head: { sha: head, ref: "feature" },
      base: { ref: "main", sha: "1".repeat(40) },
    },
  };
  assert.deepEqual(readChecksEvent("pull_request", JSON.stringify(event)), {
    ok: true,
    value: { kind: "pull_request", head, base: "main" },
  });
});

// Each case is the run's event name and its event file: `event` as JSON,
// `event_text` as raw text, or neither where no event file is there.
interface EventCase {
  readonly event_name: string;
  readonly event?: unknown;
  readonly event_text?: string;
}

test("the checks action's event's table of wrong cases", (t) => {
  for (const each of table("checks-event")) {
    const { event_name, event, event_text } = JSON.parse(each.text) as EventCase;
    const text = event_text ?? (event === undefined ? undefined : JSON.stringify(event));
    const answer = readChecksEvent(event_name, text);
    assert.equal(answer.ok, false, each.name);
    t.assert.snapshot({ case: each.name, answer });
  }
});
