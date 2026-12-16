import assert from "node:assert/strict";
import { test } from "node:test";
import { apiOf, backendIds, downloadArtifact, findArtifacts, keepArtifact } from "./artifact.ts";
import { sha256 } from "./install.ts";
import { FakeSystem } from "./system.fake.ts";

/** A runtime token, as the runner gives it: a JWT whose scp names the run's and job's ids. */
function runtimeToken(scp: string): string {
  const part = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");
  return `${part({ alg: "RS256" })}.${part({ scp, exp: 1 })}.signature`;
}

const token = runtimeToken("Actions.ExampleScope Actions.Results:run-7:job-9");
const results = "https://results.example/";
const twirp = "https://results.example/twirp/github.actions.results.api.v1.ArtifactService";
const upload = "https://blob.example/container/sluice-run.zip?sig=x";
const zip = new TextEncoder().encode("PK the zip");

function runner(): FakeSystem {
  return new FakeSystem({ ACTIONS_RUNTIME_TOKEN: token, ACTIONS_RESULTS_URL: results });
}

function bodyOf(body: Uint8Array | undefined): unknown {
  return JSON.parse(new TextDecoder().decode(body));
}

test("the run's and job's ids are read from the runtime token's scp claim", () => {
  assert.deepEqual(backendIds(token), { ok: true, value: { run: "run-7", job: "job-9" } });
  assert.equal(backendIds(runtimeToken("Actions.GenericRead:1")).ok, false);
  assert.equal(backendIds("not a token").ok, false);
});

test("an artifact is created, uploaded as a block blob and finalized with its size and digest", async () => {
  const system = runner();
  system.serve("POST", `${twirp}/CreateArtifact`, {
    status: 200,
    bytes: JSON.stringify({ ok: true, signed_upload_url: upload }),
  });
  system.serve("PUT", upload, { status: 201, statusText: "Created" });
  system.serve("POST", `${twirp}/FinalizeArtifact`, {
    status: 200,
    bytes: JSON.stringify({ ok: true, artifact_id: "1234" }),
  });
  assert.deepEqual(await keepArtifact(system, "sluice-run", zip), { ok: true, value: "1234" });
  const [create, put, finalize] = system.actsOf("request");
  assert.equal(create?.method, "POST");
  assert.equal(create?.headers.authorization, `Bearer ${token}`);
  assert.equal(create?.headers["content-type"], "application/json");
  assert.deepEqual(bodyOf(create?.body), {
    workflow_run_backend_id: "run-7",
    workflow_job_run_backend_id: "job-9",
    name: "sluice-run",
    version: 4,
  });
  assert.equal(put?.url, upload);
  assert.equal(put?.headers["x-ms-blob-type"], "BlockBlob");
  assert.equal(put?.headers.authorization, undefined);
  assert.deepEqual(put?.body, zip);
  assert.deepEqual(bodyOf(finalize?.body), {
    workflow_run_backend_id: "run-7",
    workflow_job_run_backend_id: "job-9",
    name: "sluice-run",
    size: String(zip.length),
    hash: `sha256:${sha256(zip)}`,
  });
});

test("a refused creation names the call, the artifact and 403, and uploads nothing", async () => {
  const system = runner();
  system.serve("POST", `${twirp}/CreateArtifact`, {
    status: 403,
    statusText: "Forbidden",
    bytes: '{"code":"permission_denied","msg":"no"}',
  });
  assert.deepEqual(await keepArtifact(system, "sluice-run", zip), {
    ok: false,
    words:
      'CreateArtifact of the artifact sluice-run answered 403 Forbidden: {"code":"permission_denied","msg":"no"}',
  });
  assert.equal(system.actsOf("request").length, 1);
});

test("a refused upload, and a refused finalize, name their call", async () => {
  const system = runner();
  system.serve("POST", `${twirp}/CreateArtifact`, {
    status: 200,
    bytes: JSON.stringify({ ok: true, signed_upload_url: upload }),
  });
  system.serve("PUT", upload, { status: 413, statusText: "Request Entity Too Large" });
  const put = await keepArtifact(system, "sluice-run-linux-x64", zip);
  assert.match(put.ok ? "" : put.words, /^the upload of the artifact sluice-run-linux-x64 .* 413/);

  system.serve("PUT", upload, { status: 201 });
  system.serve("POST", `${twirp}/FinalizeArtifact`, { status: 200, bytes: '{"ok":false}' });
  const finalized = await keepArtifact(system, "sluice-run", zip);
  assert.deepEqual(finalized, {
    ok: false,
    words: 'FinalizeArtifact of the artifact sluice-run answered 200: {"ok":false}',
  });
});

test("a runner with no runtime token keeps no artifact, and says so", async () => {
  const got = await keepArtifact(
    new FakeSystem({ ACTIONS_RESULTS_URL: results }),
    "sluice-run",
    zip,
  );
  assert.deepEqual(got, {
    ok: false,
    words: "the runner gives no ACTIONS_RUNTIME_TOKEN, so the artifact sluice-run cannot be kept",
  });
});

const api = apiOf(
  { GITHUB_API_URL: "https://api.github.com", GITHUB_REPOSITORY: "acme/web" },
  "ghs_ab",
);
const runs = "https://api.github.com/repos/acme/web/actions/runs";

test("an artifact is found by name, the newest of that name that has not expired", async () => {
  const system = new FakeSystem();
  system.serve("GET", `${runs}/41/artifacts?name=sluice-run&per_page=100&page=1`, {
    status: 200,
    bytes: JSON.stringify({
      total_count: 3,
      artifacts: [
        { id: 5, name: "sluice-run", expired: false },
        { id: 8, name: "sluice-run", expired: false },
        { id: 9, name: "sluice-run", expired: true },
      ],
    }),
  });
  assert.deepEqual(await findArtifacts(system, api, "41", { name: "sluice-run" }), {
    ok: true,
    value: [{ id: 8, name: "sluice-run" }],
  });
  const [listed] = system.actsOf("request");
  assert.equal(listed?.headers.authorization, "Bearer ghs_ab");
  assert.equal(listed?.headers["x-github-api-version"], "2022-11-28");
});

test("a head's reports are each sluice-run-<system> of the triggering run, across pages", async () => {
  const system = new FakeSystem();
  const others = Array.from({ length: 99 }, (_, index) => ({
    id: 100 + index,
    name: `other-${index}`,
  }));
  system.serve("GET", `${runs}/40/artifacts?per_page=100&page=1`, {
    status: 200,
    bytes: JSON.stringify({
      total_count: 101,
      artifacts: [{ id: 2, name: "sluice-run-linux-x64" }, ...others],
    }),
  });
  system.serve("GET", `${runs}/40/artifacts?per_page=100&page=2`, {
    status: 200,
    bytes: JSON.stringify({
      total_count: 101,
      artifacts: [{ id: 3, name: "sluice-run-linux-arm64" }],
    }),
  });
  assert.deepEqual(await findArtifacts(system, api, "40", { prefix: "sluice-run-" }), {
    ok: true,
    value: [
      { id: 3, name: "sluice-run-linux-arm64" },
      { id: 2, name: "sluice-run-linux-x64" },
    ],
  });
});

test("a list the API refuses names the run and the answer", async () => {
  const system = new FakeSystem();
  system.serve("GET", `${runs}/41/artifacts?name=sluice-run&per_page=100&page=1`, {
    status: 403,
    statusText: "Forbidden",
    bytes: '{"message":"Resource not accessible by integration"}',
  });
  assert.deepEqual(await findArtifacts(system, api, "41", { name: "sluice-run" }), {
    ok: false,
    words:
      'the list of the artifact sluice-run of the workflow run 41 answered 403 Forbidden: {"message":"Resource not accessible by integration"}',
  });
});

test("an artifact's zip is downloaded where the API redirects, with no Authorization to that host", async () => {
  const system = new FakeSystem();
  const blob = "https://pipelines.example/artifact.zip?sig=x";
  system.serve("GET", "https://api.github.com/repos/acme/web/actions/artifacts/8/zip", {
    status: 302,
    headers: { location: blob },
  });
  system.serve("GET", blob, { status: 200, bytes: zip });
  assert.deepEqual(await downloadArtifact(system, api, { id: 8, name: "sluice-run" }), {
    ok: true,
    value: zip,
  });
  const [asked, fetched] = system.actsOf("request");
  assert.equal(asked?.headers.authorization, "Bearer ghs_ab");
  assert.equal(fetched?.headers.authorization, undefined);
});

test("an artifact whose zip is gone names the artifact and the answer", async () => {
  const got = await downloadArtifact(new FakeSystem(), api, { id: 8, name: "sluice-run" });
  assert.deepEqual(got, {
    ok: false,
    words:
      "the artifact sluice-run: the download of https://api.github.com/repos/acme/web/actions/artifacts/8/zip failed: 404 Not Found",
  });
});
