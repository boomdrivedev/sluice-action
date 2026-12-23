import assert from "node:assert/strict";
import { test } from "node:test";
import { checksPost } from "./checks-post.ts";
import { FakeSystem } from "./system.fake.ts";
import { readZip } from "./zip.ts";

const run = "/t/sluice-action-1";
const sluice = `${run}/bin/sluice`;
const twirp = "https://results.example/twirp/github.actions.results.api.v1.ArtifactService";
const setupFolders = [
  `${run}/proto/shims`,
  `${run}/proto/bin`,
  "/nix/store/hjx1wsj7r5zgmzsj3fw9r5g4qafxhj45-devenv-2.4.0/bin",
  `${run}/nix/home/.nix-profile/bin`,
];
const upload = "https://blob.example/report.zip?sig=x";
const part = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");
const runtime = `${part({})}.${part({ scp: "Actions.Results:r:j" })}.s`;

interface Post {
  readonly state?: Record<string, string>;
  readonly env?: Record<string, string>;
  /** Whether `sluice job run` named a checkout. */
  readonly checkout?: boolean;
  /** Whether `sluice job run` kept a report. */
  readonly report?: boolean;
  readonly release?: { code: number; stderr: string };
  readonly create?: number;
}

/** The post step's runner, after a main step that saved its state. */
function runner(given: Post = {}): FakeSystem {
  const system = new FakeSystem({
    PATH: "/usr/bin",
    RUNNER_TEMP: "/t",
    ACTIONS_RUNTIME_TOKEN: runtime,
    ACTIONS_RESULTS_URL: "https://results.example/",
    INPUT_TOKEN: "ghs_ab",
    STATE_folder: run,
    STATE_sluice: sluice,
    STATE_artifact: "sluice-run",
    STATE_own_machine: "true",
    STATE_path: setupFolders.slice(0, 2).join("\n"),
    STATE_proto_home: `${run}/proto`,
    ...given.state,
    ...given.env,
  });
  system.placeFolder(`${run}/clone`);
  system.placeFolder(`${run}/out`);
  if (given.checkout ?? true) system.place(`${run}/checkout`, "/w/places/main-4\nmain-4\n");
  if (given.report ?? true) {
    system.place(`${run}/out/report.json`, '{"checks":["cli:build"]}');
    system.place(`${run}/out/proof/cli-build.txt`, "built\n");
  }
  system.programs.set(sluice, async (args, _options, fake) => {
    const release = given.release ?? { code: 0, stderr: "" };
    if (release.code !== 0) {
      const out = args[args.indexOf("--out") + 1];
      await fake.writeFile(`${out}/why`, release.stderr, 0o644);
    }
    return { code: release.code, stdout: "", stderr: release.stderr };
  });
  system.serve("POST", `${twirp}/CreateArtifact`, {
    status: given.create ?? 200,
    ...(given.create === undefined || given.create === 200
      ? { bytes: JSON.stringify({ ok: true, signed_upload_url: upload }) }
      : { statusText: "Forbidden", bytes: '{"code":"permission_denied"}' }),
  });
  system.serve("PUT", upload, { status: 201 });
  system.serve("POST", `${twirp}/FinalizeArtifact`, {
    status: 200,
    bytes: '{"ok":true,"artifact_id":"5"}',
  });
  return system;
}

function kept(system: FakeSystem) {
  const put = system.actsOf("request").find((each) => each.method === "PUT");
  if (put?.body === undefined) return undefined;
  const read = readZip(put.body);
  assert.ok(read.ok);
  return read.value.map((entry) => entry.name);
}

function created(system: FakeSystem): unknown {
  const create = system.actsOf("request").find((each) => each.url.endsWith("/CreateArtifact"));
  return create === undefined ? undefined : JSON.parse(new TextDecoder().decode(create.body));
}

test("after the repository's own steps, the post step releases the checkout in the clone", async () => {
  // A step of the repository's own pointed the job's PROTO_HOME and PATH at
  // another proto: the release still has the run's.
  const system = runner({
    env: { PROTO_HOME: "/home/runner/.proto", PATH: "/home/runner/.proto/shims:/usr/bin" },
  });
  assert.equal(await checksPost(system), 0);
  const [release] = system.actsOf("run");
  assert.equal(release?.program, sluice);
  assert.deepEqual(release?.args, [
    "job",
    "release",
    "--checkout",
    `${run}/checkout`,
    "--out",
    `${run}/out`,
    "--own-machine",
  ]);
  assert.equal(release?.cwd, `${run}/clone`);
  assert.equal(
    release?.env.PATH,
    `${run}/bin:${run}/proto/shims:${run}/proto/bin:/home/runner/.proto/shims:/usr/bin`,
  );
  assert.equal(release?.env.PROTO_HOME, `${run}/proto`);
  for (const name of ["INPUT_TOKEN", "ACTIONS_RUNTIME_TOKEN", "STATE_folder"]) {
    assert.equal(release?.env[name], undefined, name);
  }
});

test("after a run that installed no setup, the release has the run's bin alone before PATH", async () => {
  const system = runner({ state: { STATE_path: "", STATE_proto_home: "" } });
  assert.equal(await checksPost(system), 0);
  const [release] = system.actsOf("run");
  assert.equal(release?.env.PATH, `${run}/bin:/usr/bin`);
  assert.equal(release?.env.PROTO_HOME, undefined);
});

/** The programs run and the folders removed, in their order. */
function order(system: FakeSystem): string[] {
  return system.acts.flatMap((act) =>
    act.kind === "run"
      ? [[act.program, ...act.args].slice(0, 4).join(" ")]
      : act.kind === "remove"
        ? [`remove ${act.path}`]
        : [],
  );
}

/** The runner after a main step that installed a chain with Nix, whose sudo removes as root does. */
function afterNix(given: Post = {}): FakeSystem {
  const system = runner({
    ...given,
    state: { STATE_path: setupFolders.join("\n"), STATE_nix: "true", ...given.state },
  });
  system.placeFolder("/nix/store");
  system.programs.set("sudo", (args, _options, fake) => {
    for (const path of [...fake.folders.keys()]) {
      if (path === args[2] || path.startsWith(`${args[2]}/`)) fake.folders.delete(path);
    }
    return { code: 0, stdout: "", stderr: "" };
  });
  return system;
}

test("after a chain, the release has the folders and PROTO_HOME the run had, and then /nix goes", async () => {
  const system = afterNix();
  assert.equal(await checksPost(system), 0);
  const [release] = system.actsOf("run");
  assert.equal(release?.env.PATH, [`${run}/bin`, ...setupFolders, "/usr/bin"].join(":"));
  assert.equal(release?.env.PROTO_HOME, `${run}/proto`);
  assert.deepEqual(order(system), [
    `${sluice} job release --checkout`,
    `remove ${run}`,
    "sudo rm -rf /nix",
  ]);
  assert.equal(system.modeOf("/nix"), undefined);
});

test("after a main step that failed in Nix's install, the half-made /nix goes", async () => {
  const system = afterNix({
    state: { STATE_path: "", STATE_proto_home: "" },
    report: false,
    checkout: false,
  });
  assert.equal(await checksPost(system), 0);
  assert.equal(order(system).at(-1), "sudo rm -rf /nix");
  assert.equal(system.modeOf("/nix"), undefined);
  assert.equal(system.modeOf(run), undefined);
});

test("a /nix that the main step did not make is left as it was", async () => {
  const system = afterNix({ state: { STATE_path: "", STATE_proto_home: "", STATE_nix: "" } });
  assert.equal(await checksPost(system), 0);
  assert.deepEqual(order(system), [`${sluice} job release --checkout`, `remove ${run}`]);
  assert.equal(system.modeOf("/nix/store"), 0o755);
});

test("a /nix that cannot be removed fails the step, naming /nix and the words, after a release that failed too", async () => {
  const system = afterNix({ release: { code: 1, stderr: "not released\n" } });
  system.programs.set("sudo", () => ({
    code: 1,
    stdout: "",
    stderr: "rm: cannot remove '/nix': Device or resource busy\n",
  }));
  assert.equal(await checksPost(system), 1);
  assert.deepEqual(system.printed.slice(-2), [
    "::error::sluice job release exited 1: not released",
    "::error::the removal of /nix, the Nix that sluice-action installed, exited 1: rm: cannot remove '/nix': Device or resource busy",
  ]);
  assert.equal(system.modeOf(run), undefined);
});

test("a main step that installed no sluice runs no sluice command and keeps no report", async () => {
  const system = runner({ state: { STATE_sluice: "", STATE_artifact: "" } });
  assert.equal(await checksPost(system), 0);
  assert.deepEqual(system.actsOf("run"), []);
  assert.deepEqual(system.actsOf("request"), []);
  assert.deepEqual(system.actsOf("remove"), [{ kind: "remove", path: run }]);
});

test("a main step that made no folder leaves the post step nothing to do", async () => {
  const system = new FakeSystem({ RUNNER_TEMP: "/t" });
  assert.equal(await checksPost(system), 0);
  assert.deepEqual(system.acts, []);
});

test("a self-hosted runner's release is given no --own-machine, as its run was not", async () => {
  const system = runner({ state: { STATE_own_machine: "false" } });
  assert.equal(await checksPost(system), 0);
  assert.ok(!system.actsOf("run")[0]?.args.includes("--own-machine"));
});

test("a dispatch's run keeps its report as sluice-run, its files at their paths under out", async () => {
  const system = runner();
  assert.equal(await checksPost(system), 0);
  assert.deepEqual(created(system), {
    workflow_run_backend_id: "r",
    workflow_job_run_backend_id: "j",
    name: "sluice-run",
    version: 4,
  });
  assert.deepEqual(kept(system), ["proof/cli-build.txt", "report.json"]);
});

test("a pull request's head on linux-arm64 keeps its report as sluice-run-linux-arm64", async () => {
  const system = runner({
    state: { STATE_artifact: "sluice-run-linux-arm64", STATE_own_machine: "false" },
  });
  assert.equal(await checksPost(system), 0);
  assert.equal((created(system) as { name: string }).name, "sluice-run-linux-arm64");
});

test("a release that fails keeps the report first, with its why, then fails naming 1", async () => {
  const system = runner({
    release: { code: 1, stderr: "sluice job release: the release command failed\n" },
  });
  assert.equal(await checksPost(system), 1);
  assert.deepEqual(kept(system), ["proof/cli-build.txt", "report.json", "why"]);
  assert.equal(
    system.printed.at(-1),
    "::error::sluice job release exited 1: sluice job release: the release command failed",
  );
  const order = system.acts.map((act) => act.kind);
  assert.ok(order.indexOf("request") < order.indexOf("remove"));
});

test("a run that kept nothing is still released, keeps no artifact, and says so", async () => {
  const system = runner({ report: false, checkout: false });
  assert.equal(await checksPost(system), 0);
  assert.deepEqual(
    system.actsOf("run").map((each) => [each.program, each.args[1], each.cwd]),
    [[sluice, "release", `${run}/clone`]],
  );
  assert.deepEqual(system.actsOf("request"), []);
  assert.ok(
    system.printed.includes(
      "the run kept no report, so sluice-action keeps no artifact sluice-run",
    ),
  );
});

test("a failed setup's step and why are kept as sluice-run", async () => {
  const system = runner({
    state: { STATE_path: "", STATE_proto_home: "" },
    report: false,
    checkout: false,
  });
  system.place(`${run}/out/step`, "setup", 0o600);
  system.place(`${run}/out/why`, "could not start: sluice job setup exited 1", 0o600);
  assert.equal(await checksPost(system), 0);
  assert.equal((created(system) as { name: string }).name, "sluice-run");
  assert.deepEqual(kept(system), ["step", "why"]);
});

test("a refused upload fails naming sluice-run and 403, and the run's folder no longer exists", async () => {
  const system = runner({ create: 403 });
  assert.equal(await checksPost(system), 1);
  assert.match(
    system.printed.at(-1) ?? "",
    /^::error::CreateArtifact of the artifact sluice-run answered 403/,
  );
  assert.equal(system.modeOf(run), undefined);
  assert.equal(system.text(`${run}/out/report.json`), undefined);
});

test("whatever came before, the folder goes, and no cache is saved", async () => {
  for (const given of [{}, { create: 403 }, { release: { code: 1, stderr: "x" } }]) {
    const system = runner(given);
    await checksPost(system);
    assert.deepEqual(system.actsOf("remove"), [{ kind: "remove", path: run }]);
    for (const request of system.actsOf("request")) {
      assert.doesNotMatch(request.url, /cache/i);
    }
  }
});
