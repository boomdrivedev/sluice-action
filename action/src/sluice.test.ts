import assert from "node:assert/strict";
import { test } from "node:test";
import {
  ownMachine,
  readSetupAnswer,
  releaseArgs,
  runArgs,
  setupArgs,
  signArgs,
  type Target,
} from "./sluice.ts";
import type { Ran } from "./system.ts";
import { table } from "./table.ts";

const claim: Target = { kind: "claim", claim: "pool/github/4", branch: "main" };
const head: Target = { kind: "head", head: "4f2c9e1", branch: "main", system: "linux-x64" };

test("a runner GitHub hosts is the run's own machine, and no other runner is", () => {
  assert.equal(ownMachine({ RUNNER_ENVIRONMENT: "github-hosted" }), true);
  assert.equal(ownMachine({ RUNNER_ENVIRONMENT: "self-hosted" }), false);
  assert.equal(ownMachine({}), false);
  assert.equal(ownMachine({ RUNNER_ENVIRONMENT: "GitHub-Hosted" }), false);
});

test("a claimed run's setup names its claim, and a head's the branch alone", () => {
  assert.deepEqual(setupArgs(claim), [
    "job",
    "setup",
    "--branch",
    "main",
    "--claim",
    "pool/github/4",
    "--json",
  ]);
  assert.deepEqual(setupArgs(head), ["job", "setup", "--branch", "main", "--json"]);
});

test("a claimed run on a runner GitHub hosts runs with --own-machine", () => {
  assert.deepEqual(runArgs(claim, "/t/out", "/t/checkout", true), [
    "job",
    "run",
    "--claim",
    "pool/github/4",
    "--branch",
    "main",
    "--out",
    "/t/out",
    "--checkout",
    "/t/checkout",
    "--own-machine",
  ]);
});

test("a head's run on a self-hosted runner names its system, and no --own-machine", () => {
  assert.deepEqual(runArgs(head, "/t/out", "/t/checkout", false), [
    "job",
    "run",
    "--head",
    "4f2c9e1",
    "--branch",
    "main",
    "--system",
    "linux-x64",
    "--out",
    "/t/out",
    "--checkout",
    "/t/checkout",
  ]);
});

test("the release takes the same machine as the run", () => {
  assert.deepEqual(releaseArgs("/t/checkout", "/t/out", true), [
    "job",
    "release",
    "--checkout",
    "/t/checkout",
    "--out",
    "/t/out",
    "--own-machine",
  ]);
  assert.deepEqual(releaseArgs("/t/checkout", "/t/out", false), [
    "job",
    "release",
    "--checkout",
    "/t/checkout",
    "--out",
    "/t/out",
  ]);
});

test("a sign names its claim, or its head for its base and system, from its report", () => {
  assert.deepEqual(signArgs(claim, "/t/report-1", "/t/sign-1"), [
    "job",
    "sign",
    "--claim",
    "pool/github/4",
    "--branch",
    "main",
    "--from",
    "/t/report-1",
    "--out",
    "/t/sign-1",
  ]);
  assert.deepEqual(signArgs(head, "/t/report-1", "/t/sign-1").slice(2, 8), [
    "--head",
    "4f2c9e1",
    "--branch",
    "main",
    "--system",
    "linux-x64",
  ]);
});

test("a pool that names proto, and one that names no setup, are read", () => {
  assert.deepEqual(
    readSetupAnswer({ code: 0, stdout: '{"pool":"github","setup":["proto"]}\n', stderr: "" }),
    { ok: true, value: { pool: "github", setup: ["proto"] } },
  );
  assert.deepEqual(
    readSetupAnswer({ code: 0, stdout: '{"pool":"github","setup":[]}\n', stderr: "" }),
    { ok: true, value: { pool: "github", setup: [] } },
  );
});

// Each case is what `sluice job setup --json` answered: its exit code, its
// standard output and its standard error.
test("sluice job setup's answer's table of wrong cases", (t) => {
  for (const each of table("setup-answer")) {
    const answer = readSetupAnswer(JSON.parse(each.text) as Ran);
    assert.equal(answer.ok, false, each.name);
    t.assert.snapshot({ case: each.name, answer });
  }
});
