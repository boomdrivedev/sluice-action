import assert from "node:assert/strict";
import { test } from "node:test";
import { authorization, clone, clonePlan, readRepository } from "./clone.ts";
import type { RunOptions } from "./system.ts";
import { FakeSystem } from "./system.fake.ts";

const sha = "9a1c0de".padEnd(40, "0");
const head = "4f2c9e1".padEnd(40, "0");
const token = "ghs_ab";
const env = { PATH: "/usr/bin:/bin", HOME: "/home/runner" };
const repository = { server: "https://github.com", repository: "acme/web" };

/** A runner whose git makes a clone's .git/config, as `git init` does, and answers 0. */
function runner(): FakeSystem {
  const system = new FakeSystem(env);
  system.placeFolder("/t/run", 0o700);
  system.programs.set("git", async (args: readonly string[], _options: RunOptions, fake) => {
    if (args[0] === "init") {
      const folder = args.at(-1) ?? "";
      await fake.makeFolder(`${folder}/.git`, 0o755);
      await fake.writeFile(
        `${folder}/.git/config`,
        "[core]\n\trepositoryformatversion = 0\n",
        0o644,
      );
    }
    return { code: 0, stdout: "", stderr: "" };
  });
  return system;
}

test("each event's clone checks out its commit, and the sign action's workflow_run fetches the head", () => {
  assert.deepEqual(clonePlan("workflow_dispatch", sha, undefined), { checkout: sha });
  assert.deepEqual(clonePlan("pull_request", sha, head), { checkout: head });
  assert.deepEqual(clonePlan("workflow_run", sha, head), { checkout: sha, fetch: head });
});

test("a dispatch's clone runs git in order, its token in the configuration alone", async () => {
  const system = runner();
  const got = await clone(system, repository, token, "/t/run/clone", { checkout: sha }, env);
  assert.deepEqual(got, { ok: true, value: "/t/run/clone" });
  const gitEnv = { ...env, GIT_TERMINAL_PROMPT: "0" };
  assert.deepEqual(
    system.actsOf("run").map(({ program, args, env }) => ({ program, args, env })),
    [
      { program: "git", args: ["init", "--quiet", "/t/run/clone"], env: gitEnv },
      {
        program: "git",
        args: [
          "-C",
          "/t/run/clone",
          "fetch",
          "--quiet",
          "--depth",
          "1",
          "--no-tags",
          "origin",
          sha,
        ],
        env: gitEnv,
      },
      {
        program: "git",
        args: ["-C", "/t/run/clone", "checkout", "--quiet", "--detach", sha],
        env: gitEnv,
      },
    ],
  );
  assert.equal(
    system.text("/t/run/clone/.git/config"),
    [
      "[core]",
      "\trepositoryformatversion = 0",
      '[remote "origin"]',
      "\turl = https://github.com/acme/web",
      "\tfetch = +refs/heads/*:refs/remotes/origin/*",
      '[http "https://github.com/"]',
      `\textraheader = ${authorization(token)}`,
      "",
    ].join("\n"),
  );
  assert.equal(system.modeOf("/t/run/clone/.git/config"), 0o600);
});

test("no argument and no variable of any git command holds the token", async () => {
  const system = runner();
  await clone(system, repository, token, "/t/run/clone", { checkout: sha, fetch: head }, env);
  const header = authorization(token);
  for (const run of system.actsOf("run")) {
    for (const each of [...run.args, ...Object.values(run.env)]) {
      assert.ok(!each.includes(token) && !each.includes(header.slice(22)), each);
    }
  }
});

test("a pull request's clone checks out its head, not the merge commit", async () => {
  const system = runner();
  await clone(system, repository, token, "/t/run/clone", clonePlan("pull_request", sha, head), env);
  const checkout = system.actsOf("run").find((run) => run.args.includes("checkout"));
  assert.deepEqual(checkout?.args, ["-C", "/t/run/clone", "checkout", "--quiet", "--detach", head]);
});

test("the sign action's clone fetches the head after its own commit", async () => {
  const system = runner();
  await clone(system, repository, token, "/t/run/clone", clonePlan("workflow_run", sha, head), env);
  const runs = system.actsOf("run").map((run) => run.args.slice(2, 3).concat(run.args.slice(-1)));
  assert.deepEqual(runs, [
    ["/t/run/clone", "/t/run/clone"],
    ["fetch", sha],
    ["checkout", sha],
    ["fetch", head],
  ]);
});

test("a fetch git refuses fails naming git's verb, its exit and its words", async () => {
  const system = runner();
  const real = system.programs.get("git");
  system.programs.set("git", (args, options, fake) =>
    args.includes("fetch")
      ? { code: 128, stdout: "", stderr: "fatal: could not read Username\n" }
      : (real?.(args, options, fake) ?? { code: 0, stdout: "", stderr: "" }),
  );
  const got = await clone(system, repository, token, "/t/run/clone", { checkout: sha }, env);
  assert.deepEqual(got, {
    ok: false,
    words: "git fetch exited 128: fatal: could not read Username",
  });
});

test("the runner's repository is read, and a wrong one refused", () => {
  assert.deepEqual(
    readRepository({ GITHUB_SERVER_URL: "https://github.com/", GITHUB_REPOSITORY: "acme/web" }),
    { ok: true, value: repository },
  );
  assert.equal(
    readRepository({ GITHUB_SERVER_URL: "github.com", GITHUB_REPOSITORY: "acme/web" }).ok,
    false,
  );
  assert.equal(
    readRepository({ GITHUB_SERVER_URL: "https://github.com", GITHUB_REPOSITORY: "web" }).ok,
    false,
  );
});
