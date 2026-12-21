import assert from "node:assert/strict";
import { createHash, createPublicKey, verify } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { sha256 } from "./install.ts";
import { releaseFile } from "./release.ts";
import { pae } from "./sigstore.ts";
import { signRun } from "./sign-run.ts";
import type { HttpRequest } from "./system.ts";
import { FakeSystem, type Program } from "./system.fake.ts";
import { readZip, writeZip } from "./zip.ts";

const sha = "9a1c0de".padEnd(40, "0");
const head = "4f2c9e1".padEnd(40, "0");
const run = "/t/sluice-action-1";
const sluice = `${run}/bin/sluice`;
const archive = new TextEncoder().encode("sluice's archive");
const cases = join(import.meta.dirname, "cases", "sigstore");
const read = (name: string) => readFileSync(join(cases, name), "utf8");
const runs = "https://api.github.com/repos/acme/web/actions/runs";
const artifacts = "https://api.github.com/repos/acme/web/actions/artifacts";
const twirp = "https://results.example/twirp/github.actions.results.api.v1.ArtifactService";
const part = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");
const runtime = `${part({})}.${part({ scp: "Actions.Results:r:j" })}.s`;
const report = writeZip([
  { name: "report.json", bytes: new TextEncoder().encode('{"checks":["cli:build"]}') },
  { name: "proof/cli-build.txt", bytes: new TextEncoder().encode("built\n") },
]);

const dispatchEvent = {
  inputs: { claim: "pool/github/4", branch: "main" },
  repository: { visibility: "public" },
};
const workflowRunEvent = (pullRequests: unknown[], headRepository = "acme/web") => ({
  workflow_run: {
    id: 40,
    name: "sluice-pr",
    head_sha: head,
    head_branch: "feature",
    head_repository: { full_name: headRepository },
    pull_requests: pullRequests,
  },
  repository: { visibility: "private" },
});
/** A pull request as GitHub's list of a commit's pull requests gives it. */
const pull = (number: number, ref: string, repository: string, base: string, state = "open") => ({
  number,
  state,
  head: { ref, sha: head, repo: { full_name: repository } },
  base: { ref: base, repo: { full_name: "acme/web" } },
});
const pulls = `https://api.github.com/repos/acme/web/commits/${head}/pulls?per_page=100&page=1`;

const text = (body: HttpRequest["body"]) =>
  typeof body === "string" ? body : new TextDecoder().decode(body ?? new Uint8Array());

/** `sluice job sign`: subjects of the report's keys where --from holds a report, none where it is empty. */
const signs: Program = async (args, _options, fake) => {
  const from = args[args.indexOf("--from") + 1] ?? "";
  const out = args[args.indexOf("--out") + 1] ?? "";
  await fake.makeFolder(out, 0o755);
  if (fake.text(`${from}/report.json`) === undefined) {
    return {
      code: 0,
      stdout: "sluice job sign: nothing to sign: the run job handed over nothing\n",
      stderr: "",
    };
  }
  await fake.writeFile(`${out}/subjects`, `${"a".repeat(64)}  cli:build\n`, 0o644);
  await fake.writeFile(`${out}/predicate-type`, "https://agentplot.github.io/sluice/run/v1", 0o644);
  await fake.writeFile(`${out}/predicate.json`, '{"run":{}}', 0o644);
  return { code: 0, stdout: "signs 1 keys\n", stderr: "" };
};

interface Signer {
  readonly eventName?: string;
  readonly event?: unknown;
  readonly env?: Record<string, string>;
  /** The artifacts of each run, by its id: each name with its zip. */
  readonly artifacts?: Record<string, Record<string, Uint8Array>>;
  /** GitHub's list of the head commit's pull requests. */
  readonly pulls?: unknown[];
  readonly fulcio?: number;
}

/** A sign job's runner, with its pin, sluice, git, tar, the REST API, the results service and Sigstore's services. */
function runner(given: Signer = {}): FakeSystem {
  const system = new FakeSystem({
    PATH: "/usr/bin:/bin",
    GITHUB_EVENT_NAME: given.eventName ?? "workflow_dispatch",
    GITHUB_EVENT_PATH: "/r/event.json",
    GITHUB_STATE: "/r/state",
    GITHUB_SERVER_URL: "https://github.com",
    GITHUB_API_URL: "https://api.github.com",
    GITHUB_REPOSITORY: "acme/web",
    GITHUB_SHA: sha,
    GITHUB_RUN_ID: "41",
    RUNNER_TEMP: "/t",
    RUNNER_OS: "Linux",
    RUNNER_ARCH: "X64",
    ACTIONS_RUNTIME_TOKEN: runtime,
    ACTIONS_RESULTS_URL: "https://results.example/",
    ACTIONS_ID_TOKEN_REQUEST_URL: "https://token.example/id?api-version=2.0",
    ACTIONS_ID_TOKEN_REQUEST_TOKEN: "id-bearer",
    INPUT_TOKEN: "ghs_ab",
    ...given.env,
  });
  system.placeFolder("/t");
  system.place("/r/event.json", JSON.stringify(given.event ?? dispatchEvent));
  const digest = sha256(archive);
  system.place(
    releaseFile,
    JSON.stringify({
      sluice: "sluice-e181483",
      assets: {
        "sluice-x86_64-linux.tar.gz": digest,
        "sluice-aarch64-linux.tar.gz": digest,
        "sluice-aarch64-darwin.tar.gz": digest,
      },
    }),
  );
  system.serve(
    "GET",
    "https://github.com/boomdrivedev/sluice/releases/download/sluice-e181483/sluice-x86_64-linux.tar.gz",
    { status: 200, bytes: archive },
  );
  system.programs.set("tar", () => ({ code: 0, stdout: "", stderr: "" }));
  system.programs.set("git", async (args, _options, fake) => {
    if (args[0] === "init") {
      await fake.makeFolder(`${args.at(-1)}/.git`, 0o755);
      await fake.writeFile(`${args.at(-1)}/.git/config`, "[core]\n", 0o644);
    }
    return { code: 0, stdout: "", stderr: "" };
  });
  system.programs.set(sluice, signs);

  let id = 0;
  for (const [runId, held] of Object.entries(
    given.artifacts ?? { "41": { "sluice-run": report } },
  )) {
    const listed = Object.entries(held).map(([name, zip]) => {
      id += 1;
      system.serve("GET", `${artifacts}/${id}/zip`, {
        status: 302,
        headers: { location: `https://blob.example/${id}.zip` },
      });
      system.serve("GET", `https://blob.example/${id}.zip`, { status: 200, bytes: zip });
      return { id, name, expired: false };
    });
    const list = (names: typeof listed) => ({
      status: 200,
      bytes: JSON.stringify({ total_count: names.length, artifacts: names }),
    });
    system.serve("GET", `${runs}/${runId}/artifacts?per_page=100&page=1`, list(listed));
    for (const name of ["sluice-run"]) {
      system.serve(
        "GET",
        `${runs}/${runId}/artifacts?name=${name}&per_page=100&page=1`,
        list(listed.filter((each) => each.name === name)),
      );
    }
  }

  system.serve("GET", pulls, {
    status: 200,
    bytes: JSON.stringify(given.pulls ?? [pull(7, "feature", "acme/web", "main")]),
  });
  system.serve("GET", "https://token.example/id?api-version=2.0&audience=sigstore", {
    status: 200,
    bytes: read("identity-answer.json"),
  });
  for (const fulcio of ["https://fulcio.sigstore.dev", "https://fulcio.githubapp.com"]) {
    system.serve(
      "POST",
      `${fulcio}/api/v2/signingCert`,
      given.fulcio === undefined
        ? { status: 201, bytes: read("fulcio-answer.json") }
        : { status: given.fulcio, statusText: "Unauthorized" },
    );
  }
  system.serve("POST", "https://rekor.sigstore.dev/api/v1/log/entries", {
    status: 201,
    bytes: read("rekor-answer.json"),
  });
  system.serve("POST", "https://timestamp.githubapp.com/api/v1/timestamp", {
    status: 201,
    bytes: Buffer.from(read("timestamp-answer.base64").trim(), "base64"),
  });
  system.serve("POST", `${twirp}/CreateArtifact`, (request) => ({
    status: 200,
    bytes: JSON.stringify({
      ok: true,
      signed_upload_url: `https://blob.example/upload/${(JSON.parse(text(request.body)) as { name: string }).name}`,
    }),
  }));
  for (const name of ["sluice-signed", "sluice-signed-linux-x64", "sluice-signed-linux-arm64"]) {
    system.serve("PUT", `https://blob.example/upload/${name}`, { status: 201 });
  }
  system.serve("POST", `${twirp}/FinalizeArtifact`, { status: 200, bytes: '{"ok":true}' });
  return system;
}

/** Each artifact the sign job kept, by name, with the files of its zip. */
function kept(system: FakeSystem): Record<string, Record<string, string>> {
  const found: Record<string, Record<string, string>> = {};
  for (const put of system.actsOf("request").filter((each) => each.method === "PUT")) {
    const zip = readZip(put.body ?? new Uint8Array());
    assert.ok(zip.ok);
    found[put.url.split("/").at(-1) ?? ""] = Object.fromEntries(
      zip.value.map((entry) => [entry.name, new TextDecoder().decode(entry.bytes)]),
    );
  }
  return found;
}

function signRuns(system: FakeSystem) {
  return system.actsOf("run").filter((each) => each.program === sluice);
}

test("a claimed run that kept its report is signed from that artifact's files", async () => {
  const system = runner();
  assert.equal(await signRun(system), 0, system.printed.join("\n"));
  const [signed] = signRuns(system);
  assert.deepEqual(signed?.args, [
    "job",
    "sign",
    "--claim",
    "pool/github/4",
    "--branch",
    "main",
    "--from",
    `${run}/report-1`,
    "--out",
    `${run}/sign-1`,
  ]);
  assert.equal(signed?.cwd, `${run}/clone`);
  const written = system.actsOf("write").map((each) => each.path);
  assert.ok(written.includes(`${run}/report-1/report.json`));
  assert.ok(written.includes(`${run}/report-1/proof/cli-build.txt`));
});

test("a claimed run signed leaves sluice-signed with bundle.json, its statement signed by the key certified", async () => {
  const system = runner();
  assert.equal(await signRun(system), 0);
  const bundles = kept(system);
  assert.deepEqual(Object.keys(bundles), ["sluice-signed"]);
  const bundle = JSON.parse(bundles["sluice-signed"]?.["bundle.json"] ?? "{}") as {
    mediaType: string;
    dsseEnvelope: { payload: string; payloadType: string; signatures: { sig: string }[] };
    verificationMaterial: { tlogEntries: unknown[] };
  };
  assert.equal(bundle.mediaType, "application/vnd.dev.sigstore.bundle.v0.3+json");
  assert.equal(bundle.verificationMaterial.tlogEntries.length, 1);
  const statement = JSON.parse(Buffer.from(bundle.dsseEnvelope.payload, "base64").toString()) as {
    subject: unknown;
    predicateType: string;
  };
  assert.deepEqual(statement.subject, [{ name: "cli:build", digest: { sha256: "a".repeat(64) } }]);
  assert.equal(statement.predicateType, "https://agentplot.github.io/sluice/run/v1");
  const asked = system.actsOf("request").find((each) => each.url.endsWith("/signingCert"));
  const key = (
    JSON.parse(text(asked?.body)) as { publicKeyRequest: { publicKey: { content: string } } }
  ).publicKeyRequest.publicKey.content;
  assert.ok(
    verify(
      "sha256",
      pae(bundle.dsseEnvelope.payloadType, Buffer.from(bundle.dsseEnvelope.payload, "base64")),
      createPublicKey(key),
      Buffer.from(bundle.dsseEnvelope.signatures[0]?.sig ?? "", "base64"),
    ),
  );
});

test("a checks job that kept no report is signed from an empty folder, which signs nothing, and passes", async () => {
  const system = runner({ artifacts: { "41": {} } });
  assert.equal(await signRun(system), 0);
  assert.equal(signRuns(system)[0]?.args[7], `${run}/report-1`);
  assert.deepEqual(kept(system), {});
  assert.ok(system.printed.some((line) => line.includes("kept no report")));
  assert.ok(!system.actsOf("request").some((each) => each.url.includes("fulcio")));
});

test("a head run on two systems is signed once for each, from its own artifact", async () => {
  const system = runner({
    eventName: "workflow_run",
    event: workflowRunEvent([{ number: 7, base: { ref: "main" } }]),
    artifacts: {
      "40": { "sluice-run-linux-x64": report, "sluice-run-linux-arm64": report, other: report },
    },
  });
  assert.equal(await signRun(system), 0);
  assert.deepEqual(
    signRuns(system).map((each) => each.args.slice(2, 10)),
    [
      ["--head", head, "--branch", "main", "--system", "linux-arm64", "--from", `${run}/report-1`],
      ["--head", head, "--branch", "main", "--system", "linux-x64", "--from", `${run}/report-2`],
    ],
  );
  assert.deepEqual(Object.keys(kept(system)).sort(), [
    "sluice-signed-linux-arm64",
    "sluice-signed-linux-x64",
  ]);
  const git = system.actsOf("run").filter((each) => each.program === "git");
  assert.deepEqual(git.at(-1)?.args.slice(-2), ["origin", head]);
  const stamped = system
    .actsOf("request")
    .filter((each) => each.url.includes("timestamp.githubapp"));
  assert.equal(stamped.length, 2);
});

test("a head whose pull request closed before its run ended is signed under the base GitHub's list names", async () => {
  const system = runner({
    eventName: "workflow_run",
    event: workflowRunEvent([]),
    pulls: [
      pull(5, "other", "acme/web", "bolt/x"),
      pull(6, "feature", "fork/web", "bolt/y"),
      pull(7, "feature", "acme/web", "main", "closed"),
    ],
    artifacts: { "40": { "sluice-run-linux-x64": report } },
  });
  assert.equal(await signRun(system), 0, system.printed.join("\n"));
  assert.deepEqual(
    signRuns(system).map((each) => each.args.slice(2, 8)),
    [["--head", head, "--branch", "main", "--system", "linux-x64"]],
  );
  assert.deepEqual(Object.keys(kept(system)), ["sluice-signed-linux-x64"]);
  const [asked] = system.actsOf("request");
  assert.equal(asked?.url, pulls);
  assert.equal(asked?.headers.authorization, "Bearer ghs_ab");
});

test("a fork's head is signed by nothing, though its artifact claims the base repository", async () => {
  const claims = writeZip([
    {
      name: "report.json",
      bytes: new TextEncoder().encode(
        '{"checks":["cli:build"],"repository":"acme/web","head_repository":"acme/web","base":"main"}',
      ),
    },
  ]);
  const system = runner({
    eventName: "workflow_run",
    event: workflowRunEvent([], "fork/web"),
    artifacts: { "40": { "sluice-run-linux-x64": claims } },
  });
  assert.equal(await signRun(system), 0);
  assert.deepEqual(system.acts, []);
  assert.match(
    system.printed[0] ?? "",
    /is on fork\/web, a fork of acme\/web, so sluice-action signs nothing of it/,
  );
});

test("a head whose pull requests name two bases fails naming both, and signs nothing", async () => {
  const system = runner({
    eventName: "workflow_run",
    event: workflowRunEvent([]),
    pulls: [pull(7, "feature", "acme/web", "main"), pull(8, "feature", "acme/web", "bolt/x")],
    artifacts: { "40": { "sluice-run-linux-x64": report } },
  });
  assert.equal(await signRun(system), 1);
  assert.deepEqual(
    system.actsOf("request").map((each) => each.url),
    [pulls],
  );
  assert.deepEqual(signRuns(system), []);
  assert.deepEqual(kept(system), {});
  assert.match(system.printed.at(-1) ?? "", /onto 2 bases, main \(#7\) and bolt\/x \(#8\)/);
});

test("a head that GitHub lists no pull request of fails, and is not read as a fork's", async () => {
  const system = runner({
    eventName: "workflow_run",
    event: workflowRunEvent([]),
    pulls: [pull(5, "other", "acme/web", "main"), pull(6, "feature", "fork/web", "main")],
    artifacts: { "40": { "sluice-run-linux-x64": report } },
  });
  assert.equal(await signRun(system), 1);
  assert.deepEqual(
    system.actsOf("request").map((each) => each.url),
    [pulls],
  );
  assert.deepEqual(signRuns(system), []);
  assert.deepEqual(kept(system), {});
  assert.equal(system.printed.length, 1);
  assert.match(system.printed[0] ?? "", /GitHub lists no pull request of the head/);
  assert.doesNotMatch(system.printed[0] ?? "", /fork/);
});

test("a job without id-token: write is refused before any act", async () => {
  const system = runner({ env: { ACTIONS_ID_TOKEN_REQUEST_URL: "" } });
  assert.equal(await signRun(system), 1);
  assert.deepEqual(system.acts, []);
  assert.match(system.printed[0] ?? "", /id-token: write/);
});

test("a push is refused naming push, before any act", async () => {
  const system = runner({ eventName: "push" });
  assert.equal(await signRun(system), 1);
  assert.deepEqual(system.acts, []);
  assert.match(system.printed[0] ?? "", /this run's event is push$/);
});

test("a certificate authority that refuses fails the step naming it and 401, and keeps no signed result", async () => {
  const system = runner({ fulcio: 401 });
  assert.equal(await signRun(system), 1);
  assert.deepEqual(kept(system), {});
  assert.match(system.printed.at(-1) ?? "", /certificate authority .* answered 401 Unauthorized/);
});

test("the sign job runs none of the combination's code: no proto, moon, nix or devenv", async () => {
  const system = runner({
    eventName: "workflow_run",
    event: workflowRunEvent([{ base: { ref: "main" } }]),
    artifacts: { "40": { "sluice-run-linux-x64": report } },
  });
  await signRun(system);
  for (const each of system.actsOf("run")) {
    assert.ok(["git", "tar", sluice].includes(each.program), each.program);
    for (const name of [
      "ACTIONS_ID_TOKEN_REQUEST_URL",
      "ACTIONS_ID_TOKEN_REQUEST_TOKEN",
      "INPUT_TOKEN",
    ]) {
      assert.equal(each.env[name], undefined, `${each.program}: ${name}`);
    }
  }
  for (const each of system.actsOf("request")) {
    assert.doesNotMatch(each.url, /proto|moon|nix|devenv/);
    assert.doesNotMatch(text(each.body), /PRIVATE KEY/);
  }
  for (const each of system.actsOf("write")) {
    assert.doesNotMatch(system.text(each.path) ?? "", /PRIVATE KEY/);
  }
});

test("the sign job moves no ref, and its folder goes whatever came before", async () => {
  for (const given of [{}, { fulcio: 401 }, { artifacts: { "41": {} } }]) {
    const system = runner(given);
    await signRun(system);
    for (const each of system.actsOf("run").filter((act) => act.program === "git")) {
      assert.ok(!each.args.includes("push"));
    }
    assert.deepEqual(system.actsOf("remove"), [{ kind: "remove", path: run }]);
    assert.equal(system.modeOf(run), undefined);
  }
});

test("each bundle's timestamp request hashes its own signature", async () => {
  const system = runner({
    eventName: "workflow_run",
    event: workflowRunEvent([{ base: { ref: "main" } }]),
    artifacts: { "40": { "sluice-run-linux-x64": report } },
  });
  await signRun(system);
  const bundle = JSON.parse(kept(system)["sluice-signed-linux-x64"]?.["bundle.json"] ?? "{}") as {
    dsseEnvelope: { signatures: { sig: string }[] };
  };
  const stamped = system.actsOf("request").find((each) => each.url.includes("timestamp.githubapp"));
  assert.equal(
    (JSON.parse(text(stamped?.body)) as { artifactHash: string }).artifactHash,
    createHash("sha256")
      .update(Buffer.from(bundle.dsseEnvelope.signatures[0]?.sig ?? "", "base64"))
      .digest("base64"),
  );
});
