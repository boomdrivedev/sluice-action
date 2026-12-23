import assert from "node:assert/strict";
import { test } from "node:test";
import { checksRun, lastWords } from "./checks-run.ts";
import { sha256 } from "./install.ts";
import { releaseFile } from "./release.ts";
import {
  answer,
  nixUrl,
  protoArchive,
  protoUrl,
  runners,
  serveSetups,
  setups,
} from "./setup.fake.ts";
import type { Ran, RunOptions } from "./system.ts";
import { FakeSystem, type Program } from "./system.fake.ts";
import { error } from "./workflow.ts";

const sha = "9a1c0de".padEnd(40, "0");
const head = "4f2c9e1".padEnd(40, "0");
const sluiceArchive = new TextEncoder().encode("sluice's archive");
const run = "/t/sluice-action-1";
const sluice = `${run}/bin/sluice`;
const checkoutPath = "/home/runner/work/_temp/sluice/places/main-4";
const sluiceUrl =
  "https://github.com/boomdrivedev/sluice/releases/download/v0.135.0/sluice-x86_64-linux.tar.gz";

const dispatchEvent = { inputs: { claim: "pool/github/4", branch: "main", system: "linux-x64" } };
const pullRequestEvent = {
  pull_request: { head: { sha: head }, base: { ref: "main" } },
};

interface Runner {
  readonly eventName?: string;
  readonly event?: unknown;
  readonly env?: Record<string, string>;
  /** What `sluice job setup` answers. */
  readonly setup?: Ran;
  /** What `sluice job run` does. */
  readonly run?: Program;
  /** action/release.json, where it is not the pin of the archive the runner serves. */
  readonly release?: string;
}

const passed: Program = async (args, _options, fake) => {
  const out = args[args.indexOf("--out") + 1] ?? "";
  const checkout = args[args.indexOf("--checkout") + 1] ?? "";
  await fake.makeFolder(out, 0o755);
  await fake.writeFile(`${out}/report.json`, "{}", 0o644);
  await fake.writeFile(checkout, `${checkoutPath}\nmain-4\n`, 0o644);
  return { code: 0, stdout: "ran cli:build\n", stderr: "" };
};

/** A runner GitHub hosts on Linux X64, with the pin, the archives, git, sluice and the programs that install a setup. */
function runner(given: Runner = {}): FakeSystem {
  const eventName = given.eventName ?? "workflow_dispatch";
  const system = new FakeSystem({
    PATH: "/usr/bin:/bin",
    HOME: "/home/runner",
    GITHUB_EVENT_NAME: eventName,
    GITHUB_EVENT_PATH: "/r/event.json",
    GITHUB_STATE: "/r/state",
    GITHUB_OUTPUT: "/r/output",
    GITHUB_ENV: "/r/env",
    GITHUB_PATH: "/r/path",
    GITHUB_SERVER_URL: "https://github.com",
    GITHUB_REPOSITORY: "acme/web",
    GITHUB_SHA: sha,
    RUNNER_TEMP: "/t",
    RUNNER_OS: "Linux",
    RUNNER_ARCH: "X64",
    RUNNER_ENVIRONMENT: "github-hosted",
    ACTIONS_RUNTIME_TOKEN: "runtime",
    ACTIONS_RESULTS_URL: "https://results.example/",
    INPUT_TOKEN: "ghs_ab",
    INPUT_SYSTEM: "",
    ...given.env,
  });
  system.placeFolder("/t");
  system.place(
    "/r/event.json",
    JSON.stringify(
      given.event ?? (eventName === "pull_request" ? pullRequestEvent : dispatchEvent),
    ),
  );
  const digest = sha256(sluiceArchive);
  system.place(
    releaseFile,
    given.release ??
      JSON.stringify({
        sluice: "0.135.0",
        assets: {
          "sluice-x86_64-linux.tar.gz": digest,
          "sluice-aarch64-linux.tar.gz": digest,
          "sluice-aarch64-darwin.tar.gz": digest,
        },
      }),
  );
  system.serve("GET", sluiceUrl, { status: 200, bytes: sluiceArchive });
  serveSetups(system, run);
  system.programs.set("git", async (args, _options, fake) => {
    if (args[0] === "init") {
      await fake.makeFolder(`${args.at(-1)}/.git`, 0o755);
      await fake.writeFile(`${args.at(-1)}/.git/config`, "[core]\n", 0o644);
    }
    return { code: 0, stdout: "", stderr: "" };
  });
  system.programs.set(sluice, (args, options: RunOptions, fake) => {
    if (args[1] === "setup") return given.setup ?? answer(setups.proto);
    return (given.run ?? passed)(args, options, fake);
  });
  return system;
}

/** The runner's STATE_* names the step saved, with their values. */
function saved(system: FakeSystem): Record<string, string> {
  const state: Record<string, string> = {};
  for (const match of (system.text("/r/state") ?? "").matchAll(/^(\w+)<<(.+)\n([\s\S]*?)\n\2$/gm)) {
    state[match[1] ?? ""] = match[3] ?? "";
  }
  return state;
}

function sluiceRuns(system: FakeSystem) {
  return system.actsOf("run").filter((each) => each.program === sluice);
}

test("a refused event leaves no download, no file and no process", async () => {
  const system = runner({ eventName: "push", event: { ref: "refs/heads/main" } });
  assert.equal(await checksRun(system), 1);
  assert.deepEqual(system.acts, []);
  assert.deepEqual(system.printed, [
    "::error::the checks action runs in a workflow_dispatch or a pull_request, and this run's event is push",
  ]);
});

test("a dispatch with no claim is refused naming the input claim, before any act", async () => {
  const system = runner({ event: { inputs: { claim: "", branch: "main" } } });
  assert.equal(await checksRun(system), 1);
  assert.deepEqual(system.acts, []);
  assert.match(system.printed[0] ?? "", /input claim/);
});

test("a pull request with no system and a malformed action/release.json fails on the input, before any act", async () => {
  const system = runner({ eventName: "pull_request", release: '{"sluice": ' });
  assert.equal(await checksRun(system), 1);
  assert.deepEqual(system.acts, []);
  assert.match(system.printed[0] ?? "", /input system is empty/);
});

test("a Windows runner is refused before any act", async () => {
  const system = runner({ env: { RUNNER_OS: "Windows" } });
  assert.equal(await checksRun(system), 1);
  assert.deepEqual(system.acts, []);
});

test("a dispatch's run whose pool names proto, on a runner GitHub hosts, keeps its report and names its checkout", async () => {
  const system = runner();
  assert.equal(await checksRun(system), 0);
  const runs = sluiceRuns(system);
  assert.deepEqual(
    runs.map((each) => each.args),
    [
      ["job", "setup", "--branch", "main", "--claim", "pool/github/4", "--json"],
      [
        "job",
        "run",
        "--claim",
        "pool/github/4",
        "--branch",
        "main",
        "--out",
        `${run}/out`,
        "--checkout",
        `${run}/checkout`,
        "--own-machine",
      ],
    ],
  );
  for (const each of runs) assert.equal(each.cwd, `${run}/clone`);
  const env = runs[1]?.env ?? {};
  assert.equal(env.PATH, `${run}/bin:${run}/proto/shims:${run}/proto/bin:/usr/bin:/bin`);
  assert.equal(env.PROTO_HOME, `${run}/proto`);
  assert.deepEqual(
    system.actsOf("request").map((each) => each.url),
    [sluiceUrl, protoUrl(runners[0].proto)],
  );
  for (const act of system.actsOf("run")) {
    for (const name of ["INPUT_TOKEN", "ACTIONS_RUNTIME_TOKEN", "ACTIONS_RESULTS_URL"]) {
      assert.equal(act.env[name], undefined, `${act.program}: ${name}`);
    }
    assert.ok(!Object.values(act.env).includes("ghs_ab"));
    assert.ok(!act.args.includes("ghs_ab"));
  }
  assert.match(
    system.text("/r/output") ?? "",
    new RegExp(`^checkout<<(.+)\\n${checkoutPath}\\n\\1\\n$`),
  );
  assert.match(
    system.text("/r/env") ?? "",
    new RegExp(`SLUICE_CHECKOUT<<(.+)\\n${checkoutPath}\\n\\1\\n$`),
  );
  assert.deepEqual(saved(system), {
    folder: run,
    artifact: "sluice-run",
    own_machine: "true",
    sluice,
    path: `${run}/proto/shims\n${run}/proto/bin`,
    proto_home: `${run}/proto`,
  });
  assert.equal(system.printed[0], "::add-mask::ghs_ab");
  assert.ok(system.printed.includes("ran cli:build"));
});

test("the dispatch's clone checks out the run's commit, and the token stays out of every argument", async () => {
  const system = runner();
  await checksRun(system);
  const git = system.actsOf("run").filter((each) => each.program === "git");
  assert.deepEqual(git.at(-1)?.args, [
    "-C",
    `${run}/clone`,
    "checkout",
    "--quiet",
    "--detach",
    sha,
  ]);
});

test("a pull request's head runs on its system, on a self-hosted runner with no --own-machine", async () => {
  const system = runner({
    eventName: "pull_request",
    env: { INPUT_SYSTEM: "linux-x64", RUNNER_ENVIRONMENT: "self-hosted" },
  });
  assert.equal(await checksRun(system), 0);
  assert.deepEqual(
    sluiceRuns(system).map((each) => each.args),
    [
      ["job", "setup", "--branch", "main", "--json"],
      [
        "job",
        "run",
        "--head",
        head,
        "--branch",
        "main",
        "--system",
        "linux-x64",
        "--out",
        `${run}/out`,
        "--checkout",
        `${run}/checkout`,
      ],
    ],
  );
  assert.equal(sluiceRuns(system)[1]?.env.PROTO_HOME, `${run}/proto`);
  assert.equal(saved(system).artifact, "sluice-run-linux-x64");
  assert.equal(saved(system).own_machine, "false");
  assert.equal(saved(system).proto_home, `${run}/proto`);
  const git = system.actsOf("run").filter((each) => each.program === "git");
  assert.deepEqual(git.at(-1)?.args.at(-1), head);
});

test("a pool that names devenv and then proto runs its checks in the chain, saved for the post step", async () => {
  const system = runner({ setup: answer(setups.devenv, setups.protoOfDevenv) });
  assert.equal(await checksRun(system), 0);
  const path = [
    `${run}/proto/shims`,
    `${run}/proto/bin`,
    `${runners[0].devenv}/bin`,
    `${run}/nix/home/.nix-profile/bin`,
  ];
  const env = sluiceRuns(system)[1]?.env ?? {};
  assert.equal(env.PATH, [`${run}/bin`, ...path, "/usr/bin:/bin"].join(":"));
  assert.equal(env.PROTO_HOME, `${run}/proto`);
  assert.deepEqual(
    system.actsOf("request").map((each) => each.url),
    [sluiceUrl, nixUrl(runners[0].nix)],
  );
  assert.equal(saved(system).path, path.join("\n"));
  assert.equal(saved(system).proto_home, `${run}/proto`);
  assert.equal(saved(system).nix, "true");
});

test("a pool that names no setup runs its checks in the job's own environment, with no setup's download", async () => {
  const jobs: Record<string, string>[] = [{}, { PROTO_HOME: "/home/runner/.proto" }];
  for (const own of jobs) {
    const system = runner({ setup: answer(), env: own });
    assert.equal(await checksRun(system), 0);
    assert.ok(system.printed.some((line) => line.startsWith("sluice job setup names no setup, ")));
    assert.deepEqual(
      system.actsOf("request").map((each) => each.url),
      [sluiceUrl],
    );
    const env = sluiceRuns(system)[1]?.env ?? {};
    assert.equal(env.PATH, `${run}/bin:/usr/bin:/bin`);
    assert.equal(env.PROTO_HOME, own.PROTO_HOME);
    assert.equal(system.text("/r/path"), undefined);
    assert.doesNotMatch(system.text("/r/env") ?? "", /PROTO_HOME/);
    for (const name of ["path", "proto_home", "nix"]) assert.equal(saved(system)[name], undefined);
  }
});

test("a setup whose archive is not the answer's fails naming both digests, and no checks run", async () => {
  const system = runner({ setup: answer(setups.protoOf("0".repeat(64))) });
  assert.equal(await checksRun(system), 1);
  assert.equal(
    system.printed.at(-1),
    `::error::proto_cli-x86_64-unknown-linux-gnu.tar.xz of proto 0.64.2, as downloaded, has the SHA-256 ${sha256(protoArchive)}, and sluice job setup names ${"0".repeat(64)}, so nothing of it is extracted`,
  );
  assert.deepEqual(
    sluiceRuns(system).map((each) => each.args[1]),
    ["setup"],
  );
  assert.equal(saved(system).path, undefined);
});

for (const [why, setup] of [
  [
    "an exit of 1",
    { code: 1, stdout: "", stderr: "main's policy names no pool other on GitHub\n" },
  ],
  [
    "a version that sluice does not hold",
    {
      code: 1,
      stdout: "",
      stderr: ".prototools names proto 0.63.1, and sluice holds proto 0.64.2\n",
    },
  ],
  ["an archive with no digest", answer(setups.protoOf(""))],
  ["an answer with no setup", { code: 0, stdout: '{"pool":"github"}\n', stderr: "" }],
] as const) {
  test(`an answer sluice refuses, ${why}, still fails before any setup's download`, async () => {
    const system = runner({ setup });
    assert.equal(await checksRun(system), 1);
    assert.match(system.printed.at(-1) ?? "", /^::error::sluice job setup exited /);
    if (setup.stderr !== "") assert.ok(system.printed.at(-1)?.endsWith(setup.stderr.trim()));
    assert.deepEqual(
      system.actsOf("request").map((each) => each.url),
      [sluiceUrl],
    );
    assert.deepEqual(
      sluiceRuns(system).map((each) => each.args[1]),
      ["setup"],
    );
    assert.equal(saved(system).path, undefined);
  });
}

test("a setup the action cannot install fails the step, and no checks run", async () => {
  const system = runner({ setup: answer(setups.proto, setups.mise) });
  assert.equal(await checksRun(system), 1);
  assert.deepEqual(
    sluiceRuns(system).map((each) => each.args[1]),
    ["setup"],
  );
  assert.equal(system.actsOf("request").length, 1);
  assert.match(system.printed.at(-1) ?? "", /::error::the setup mise installs mise/);
});

test("a claim of a pool the policy does not name fails naming sluice job setup, 1 and its words", async () => {
  const system = runner({
    setup: { code: 1, stdout: "", stderr: "main's policy names no pool other on GitHub\n" },
  });
  assert.equal(await checksRun(system), 1);
  assert.equal(
    system.printed.at(-1),
    "::error::sluice job setup exited 1: main's policy names no pool other on GitHub",
  );
  assert.equal(sluiceRuns(system).length, 1);
});

test("a run that reported nothing fails naming 3 and its words, after it names the checkout", async () => {
  const system = runner({
    run: async (args, _options, fake) => {
      await fake.writeFile(args[args.indexOf("--checkout") + 1] ?? "", `${checkoutPath}\n`, 0o644);
      return { code: 3, stdout: "", stderr: "sluice job run: the run reported nothing\n" };
    },
  });
  assert.equal(await checksRun(system), 1);
  assert.equal(
    system.printed.at(-1),
    "::error::sluice job run exited 3: sluice job run: the run reported nothing",
  );
  assert.match(system.text("/r/output") ?? "", new RegExp(checkoutPath));
  assert.equal(saved(system).sluice, sluice);
});

test("a stopped step passes its signal to sluice job run, and ends after it", async () => {
  const system = runner({
    run: async (_args, _options, fake) => {
      const signal = await fake.nextSignal();
      return { code: 130, stdout: "", stderr: `sluice job run: stopped by ${signal}, released\n` };
    },
  });
  const step = checksRun(system);
  for (let tries = 0; tries < 100 && sluiceRuns(system).length < 2; tries += 1) {
    await new Promise((resolve) => setImmediate(resolve));
  }
  system.signal("SIGINT");
  assert.equal(await step, 1);
  assert.equal(
    system.printed.at(-1),
    "::error::sluice job run exited 130: sluice job run: stopped by SIGINT, released",
  );
  assert.equal(system.text("/r/output"), undefined);
});

test("sluice's last words are its last three lines of standard error, or of its output", () => {
  assert.equal(lastWords({ code: 3, stdout: "a\n", stderr: "1\n2\n\n3\n4\n" }), "2\n3\n4");
  assert.equal(lastWords({ code: 3, stdout: "a\nb\n", stderr: "" }), "a\nb");
});

const headOnLinux: Runner = { eventName: "pull_request", env: { INPUT_SYSTEM: "linux-x64" } };

/** Checks that the step failed in its setup with the words, printed them, then handed them over, and ran no checks. */
async function handsOver(system: FakeSystem, words: string | RegExp): Promise<void> {
  // The error comes before the hand-over's first file.
  const print = system.print.bind(system);
  system.print = (line) => {
    if (line.startsWith("::error::")) assert.equal(system.modeOf(`${run}/out`), undefined);
    print(line);
  };
  assert.equal(await checksRun(system), 1);
  const why = system.text(`${run}/out/why`) ?? "";
  const start = "could not start: ";
  assert.ok(why.startsWith(start), why);
  const said = why.slice(start.length);
  if (typeof words === "string") assert.equal(said, words);
  else assert.match(said, words);
  assert.equal(system.printed.at(-1), error(said));
  assert.equal(system.text(`${run}/out/step`), "setup");
  assert.deepEqual(await system.listFiles(`${run}/out`), ["step", "why"]);
  assert.deepEqual(
    sluiceRuns(system).map((each) => each.args[1]),
    ["setup"],
  );
}

test("a setup that fails hands over its step and the words of the step's error", async () => {
  const failures: readonly (readonly [Ran, string | RegExp])[] = [
    [
      { code: 1, stdout: "", stderr: "main's policy names no pool other on GitHub\n" },
      "sluice job setup exited 1: main's policy names no pool other on GitHub",
    ],
    [{ code: 0, stdout: '{"pool":"github"}\n', stderr: "" }, /^sluice job setup exited 0/],
    [
      answer(setups.protoOf("0".repeat(64))),
      `proto_cli-x86_64-unknown-linux-gnu.tar.xz of proto 0.64.2, as downloaded, has the SHA-256 ${sha256(protoArchive)}, and sluice job setup names ${"0".repeat(64)}, so nothing of it is extracted`,
    ],
    [answer(setups.proto, setups.mise), /^the setup mise installs mise 2026\.12\.1/],
  ];
  for (const event of [{}, headOnLinux]) {
    for (const [setup, words] of failures) await handsOver(runner({ ...event, setup }), words);
  }
});

test("a setup that stops on an error of the runner hands over the error's words", async () => {
  const system = runner();
  // sluice's own archive is extracted by tar too, before the setup.
  system.programs.set("tar", (args) => {
    if (args.some((each) => each.includes("proto_cli-"))) {
      throw new Error("ENOSPC: no space left on device");
    }
    return { code: 0, stdout: "", stderr: "" };
  });
  await handsOver(system, "sluice-action failed: ENOSPC: no space left on device");
});

test("a failure outside the setup hands over nothing of the action's", async () => {
  const unfetched = runner();
  const git = unfetched.programs.get("git");
  assert.ok(git);
  unfetched.programs.set("git", (args, options, fake) =>
    args.includes("fetch")
      ? { code: 128, stdout: "", stderr: "fatal: couldn't find remote ref\n" }
      : git(args, options, fake),
  );
  assert.equal(await checksRun(unfetched), 1);
  assert.match(unfetched.printed.at(-1) ?? "", /^::error::.*128.*couldn't find remote ref/);
  assert.deepEqual(await unfetched.listFiles(`${run}/out`), []);
  assert.deepEqual(sluiceRuns(unfetched), []);

  const why = "could not start: the checkout could not be equipped";
  const unstarted = runner({
    run: async (args, _options, fake) => {
      const out = args[args.indexOf("--out") + 1] ?? "";
      await fake.makeFolder(out, 0o755);
      await fake.writeFile(`${out}/why`, why, 0o644);
      return { code: 3, stdout: "", stderr: "the checkout could not be equipped\n" };
    },
  });
  assert.equal(await checksRun(unstarted), 1);
  assert.deepEqual(await unstarted.listFiles(`${run}/out`), ["why"]);
  assert.equal(unstarted.text(`${run}/out/why`), why);
});
