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

// Each file of setup-answered/ is what the pinned sluice prints, as it is.
const answered = new Map(table("setup-answered").map((each) => [each.name, each.text]));

test("the pinned sluice's answer for devenv and then proto is read, with each release's archives", () => {
  const stdout = answered.get("devenv-and-then-proto") ?? "";
  const nix = (system: string, os: string, arch: string, sha256: string) => ({
    os,
    arch,
    sha256,
    kind: "url",
    url: `https://releases.nixos.org/nix/nix-2.36.0/nix-2.36.0-${system}.tar.xz`,
    file: `nix-2.36.0-${system}.tar.xz`,
  });
  const devenv = (hash: string, os: string, arch: string, sha256: string) => ({
    os,
    arch,
    sha256,
    kind: "store",
    storePath: `/nix/store/${hash}-devenv-2.4.0`,
  });
  assert.deepEqual(readSetupAnswer({ code: 0, stdout, stderr: "" }), {
    ok: true,
    value: {
      pool: "github",
      setup: [
        {
          name: "devenv",
          givenBy: undefined,
          installs: [
            {
              name: "nix",
              version: "2.36.0",
              archives: [
                nix(
                  "x86_64-linux",
                  "linux",
                  "x86_64",
                  "c4d1aed088f62aa729823cffa3269e880de6ce6102fecb8909f2821eedb2f2eb",
                ),
                nix(
                  "aarch64-linux",
                  "linux",
                  "aarch64",
                  "ee696971de946d311699f6dd639cccc8c6734aec9a061b8e205de0ce6515e5ae",
                ),
                nix(
                  "aarch64-darwin",
                  "macos",
                  "aarch64",
                  "0e1cadd91de1580f1c5c34d9004b65c6465f0eba055a33c203c305bf68c1e765",
                ),
              ],
            },
            {
              name: "devenv",
              version: "2.4.0",
              archives: [
                devenv(
                  "hjx1wsj7r5zgmzsj3fw9r5g4qafxhj45",
                  "linux",
                  "x86_64",
                  "963bea01138724aad2fc8a44fd2ba53eac63fed439059d483b530dc5d70025d1",
                ),
                devenv(
                  "ipsch3mipk0f177354gsnw59lrn40fhp",
                  "linux",
                  "aarch64",
                  "f89db292b6cd324d723197d012a31e159ee8677175d3de9a7c3e924fb299e0eb",
                ),
                devenv(
                  "gh411anz5b210m9az4f1n1pkb98mli35",
                  "macos",
                  "aarch64",
                  "0a5d9fdba4a4008da2428f083ab1351dbc9ba7799db4d16724b5b44d4636aa25",
                ),
              ],
            },
          ],
        },
        { name: "proto", givenBy: "devenv", installs: [] },
      ],
    },
  });
});

test("the pinned sluice's answer for a pool that names no setup is read", () => {
  const stdout = answered.get("no-setup") ?? "";
  assert.deepEqual(readSetupAnswer({ code: 0, stdout, stderr: "" }), {
    ok: true,
    value: { pool: "github", setup: [] },
  });
});

test("a key the action does not know, at any depth, is ignored", () => {
  const later = { later: "sluice's" };
  const release = {
    name: "proto",
    version: "0.64.2",
    archives: [
      {
        os: "linux",
        arch: "x86_64",
        url: "https://example.com/proto.tar.xz",
        sha256: "a".repeat(64),
        ...later,
      },
    ],
    ...later,
  };
  const setup = { name: "proto", given_by: null, installs: [release], entering: null, ...later };
  const got = readSetupAnswer({
    code: 0,
    stdout: JSON.stringify({ pool: "github", setup: [setup], ...later }),
    stderr: "",
  });
  assert.ok(got.ok);
  assert.doesNotMatch(JSON.stringify(got.value), /later|entering/);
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
