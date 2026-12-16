import assert from "node:assert/strict";
import { test } from "node:test";
import { readIdentityRequest, readSignEvent } from "./event.ts";
import { table } from "./table.ts";

const head = "4f2c9e1".padEnd(40, "0");

test("a dispatch's sign job signs its claimed run, of a public repository", () => {
  const event = {
    inputs: { claim: "pool/github/4", branch: "main" },
    repository: { visibility: "public" },
  };
  assert.deepEqual(readSignEvent("workflow_dispatch", JSON.stringify(event)), {
    ok: true,
    value: { kind: "dispatch", claim: "pool/github/4", branch: "main", visibility: "public" },
  });
});

test("a workflow_run of sluice-pr signs its head for its first pull request's base", () => {
  const event = {
    workflow_run: {
      id: 41,
      name: "sluice-pr",
      head_sha: head,
      pull_requests: [
        { number: 7, base: { ref: "main" } },
        { number: 8, base: { ref: "bolt/x" } },
      ],
    },
    repository: { visibility: "private" },
  };
  assert.deepEqual(readSignEvent("workflow_run", JSON.stringify(event)), {
    ok: true,
    value: { kind: "workflow_run", run: "41", head, base: "main", visibility: "private" },
  });
});

test("a workflow_run that names no pull request, as a fork's, has no base", () => {
  const event = {
    workflow_run: { id: 41, head_sha: head, pull_requests: [] },
    repository: { visibility: "internal" },
  };
  assert.deepEqual(readSignEvent("workflow_run", JSON.stringify(event)), {
    ok: true,
    value: { kind: "workflow_run", run: "41", head, base: undefined, visibility: "internal" },
  });
});

test("a job without id-token: write is refused, saying so", () => {
  assert.deepEqual(readIdentityRequest({ ACTIONS_ID_TOKEN_REQUEST_TOKEN: "id" }), {
    ok: false,
    words:
      "the job grants no identity token: ACTIONS_ID_TOKEN_REQUEST_URL is not set, so the sign job needs the permission id-token: write",
  });
  assert.equal(
    readIdentityRequest({ ACTIONS_ID_TOKEN_REQUEST_URL: "https://token.example/x?a=1" }).ok,
    false,
  );
  assert.deepEqual(
    readIdentityRequest({
      ACTIONS_ID_TOKEN_REQUEST_URL: "https://token.example/x?a=1",
      ACTIONS_ID_TOKEN_REQUEST_TOKEN: "id",
    }),
    { ok: true, value: { url: "https://token.example/x?a=1", token: "id" } },
  );
});

// Each case is the run's event name and its event file: `event` as JSON,
// `event_text` as raw text, or neither where no event file is there.
interface EventCase {
  readonly event_name: string;
  readonly event?: unknown;
  readonly event_text?: string;
}

test("the sign action's event's table of wrong cases", (t) => {
  for (const each of table("sign-event")) {
    const { event_name, event, event_text } = JSON.parse(each.text) as EventCase;
    const text = event_text ?? (event === undefined ? undefined : JSON.stringify(event));
    const answer = readSignEvent(event_name, text);
    assert.equal(answer.ok, false, each.name);
    t.assert.snapshot({ case: each.name, answer });
  }
});
