// The artifacts of a workflow run that carry a run's report from the checks
// job to the sign job, and the signed result to the leading host
// (a-launched-run-runs-in-one-job-and-is-signed-in-another). An artifact
// is kept as actions/upload-artifact keeps its version 4 artifacts,
// through the runner's results service: the run's and job's ids from the
// runtime token's scp claim, CreateArtifact, the zip PUT to the signed
// upload address as a block blob, and FinalizeArtifact with its size and
// SHA-256. One is found by name through the REST API with the input token,
// and its zip downloaded from where the API redirects, with no
// Authorization sent to that host. Each failure names the call, the
// artifact and the answer.

import { accept, type Checked, refuse } from "./checked.ts";
import { download } from "./download.ts";
import { isObject } from "./event.ts";
import { sha256 } from "./install.ts";
import { type Answered, answerOf, type System, succeeded } from "./system.ts";

const service = "twirp/github.actions.results.api.v1.ArtifactService";

/** The workflow run's and job's ids in the results service, `Actions.Results:<run>:<job>`. */
export interface BackendIds {
  readonly run: string;
  readonly job: string;
}

/** Reads the backend ids from the runtime token's scp claim. */
export function backendIds(runtimeToken: string): Checked<BackendIds> {
  const payload = runtimeToken.split(".")[1];
  let claims: unknown;
  try {
    claims = JSON.parse(Buffer.from(payload ?? "", "base64url").toString("utf8"));
  } catch {
    claims = undefined;
  }
  const scopes = isObject(claims) && typeof claims.scp === "string" ? claims.scp.split(" ") : [];
  for (const scope of scopes) {
    const parts = scope.split(":");
    if (parts[0] === "Actions.Results" && parts.length === 3 && parts[1] && parts[2]) {
      return accept({ run: parts[1], job: parts[2] });
    }
  }
  return refuse(
    "the runner's ACTIONS_RUNTIME_TOKEN names no Actions.Results:<run>:<job> scope, so no artifact can be kept",
  );
}

/** What an answer said, for a refusal: its status and the start of its body. */
export function said(answered: Answered): string {
  if (!answered.reached) return answered.error;
  const body = new TextDecoder().decode(answered.bytes.subarray(0, 300)).trim();
  return body === "" ? answerOf(answered) : `${answerOf(answered)}: ${body}`;
}

/** An answer's JSON object, or undefined where it holds none. */
function jsonOf(answered: Answered): Record<string, unknown> | undefined {
  if (!answered.reached) return undefined;
  try {
    const parsed: unknown = JSON.parse(new TextDecoder().decode(answered.bytes));
    return isObject(parsed) ? parsed : undefined;
  } catch {
    return undefined;
  }
}

/** Keeps a zip as an artifact of the step's own workflow run, and answers its id. */
export async function keepArtifact(
  system: System,
  name: string,
  zip: Uint8Array,
): Promise<Checked<string>> {
  const env = system.environment();
  const token = env.ACTIONS_RUNTIME_TOKEN ?? "";
  const results = env.ACTIONS_RESULTS_URL ?? "";
  if (token === "" || results === "") {
    return refuse(
      `the runner gives no ${token === "" ? "ACTIONS_RUNTIME_TOKEN" : "ACTIONS_RESULTS_URL"}, so the artifact ${name} cannot be kept`,
    );
  }
  const ids = backendIds(token);
  if (!ids.ok) return ids;
  const twirp = (method: string, body: Record<string, unknown>) =>
    system.request({
      method: "POST",
      url: new URL(`/${service}/${method}`, results).href,
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify(body),
    });
  const which = {
    workflow_run_backend_id: ids.value.run,
    workflow_job_run_backend_id: ids.value.job,
    name,
  };

  const created = await twirp("CreateArtifact", { ...which, version: 4 });
  const made = jsonOf(created);
  if (!succeeded(created) || made?.ok !== true || typeof made.signed_upload_url !== "string") {
    return refuse(`CreateArtifact of the artifact ${name} answered ${said(created)}`);
  }
  const put = await system.request({
    method: "PUT",
    url: made.signed_upload_url,
    headers: { "x-ms-blob-type": "BlockBlob", "Content-Type": "application/zip" },
    body: zip,
  });
  if (!succeeded(put)) {
    return refuse(`the upload of the artifact ${name} to its signed address answered ${said(put)}`);
  }
  const finalized = await twirp("FinalizeArtifact", {
    ...which,
    size: String(zip.length),
    hash: `sha256:${sha256(zip)}`,
  });
  const done = jsonOf(finalized);
  if (!succeeded(finalized) || done?.ok !== true) {
    return refuse(`FinalizeArtifact of the artifact ${name} answered ${said(finalized)}`);
  }
  return accept(String(done.artifact_id ?? ""));
}

/** An artifact of a workflow run, as the REST API lists it. */
export interface Artifact {
  readonly id: number;
  readonly name: string;
}

/** Where the REST API reads a run's artifacts: the API's address and the repository. */
export interface Api {
  readonly url: string;
  readonly repository: string;
  readonly token: string;
}

/** The REST API of the runner's forge, with the input token. */
export function apiOf(env: Readonly<Record<string, string>>, token: string): Api {
  return {
    url: (env.GITHUB_API_URL ?? "https://api.github.com").replace(/\/+$/, ""),
    repository: env.GITHUB_REPOSITORY ?? "",
    token,
  };
}

/** The headers of a call of the REST API, with the input token. */
export function restHeaders(api: Api): Record<string, string> {
  return {
    Authorization: `Bearer ${api.token}`,
    Accept: "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28",
  };
}

/**
 * The artifacts of a workflow run whose name is `name`, or starts with
 * `prefix`, each the newest of its name that has not expired, by name.
 */
export async function findArtifacts(
  system: System,
  api: Api,
  run: string,
  match: { readonly name: string } | { readonly prefix: string },
): Promise<Checked<Artifact[]>> {
  const what = "name" in match ? `the artifact ${match.name}` : `the artifacts ${match.prefix}*`;
  const found = new Map<string, Artifact>();
  for (let page = 1; ; page += 1) {
    const query = new URLSearchParams({
      ...("name" in match ? { name: match.name } : {}),
      per_page: "100",
      page: String(page),
    });
    const url = `${api.url}/repos/${api.repository}/actions/runs/${run}/artifacts?${query}`;
    const listed = await system.request({ method: "GET", url, headers: restHeaders(api) });
    const body = jsonOf(listed);
    const artifacts = body?.artifacts;
    if (!succeeded(listed) || !Array.isArray(artifacts)) {
      return refuse(`the list of ${what} of the workflow run ${run} answered ${said(listed)}`);
    }
    for (const each of artifacts) {
      if (!isObject(each) || typeof each.id !== "number" || typeof each.name !== "string") continue;
      if (each.expired === true) continue;
      const wanted =
        "name" in match ? each.name === match.name : each.name.startsWith(match.prefix);
      const before = found.get(each.name);
      if (wanted && (before === undefined || before.id < each.id)) {
        found.set(each.name, { id: each.id, name: each.name });
      }
    }
    const total = typeof body?.total_count === "number" ? body.total_count : 0;
    if (artifacts.length < 100 || page * 100 >= total) break;
  }
  return accept([...found.values()].sort((a, b) => a.name.localeCompare(b.name)));
}

/** Downloads an artifact's zip, sending the token to the API alone. */
export async function downloadArtifact(
  system: System,
  api: Api,
  artifact: Artifact,
): Promise<Checked<Uint8Array>> {
  const url = `${api.url}/repos/${api.repository}/actions/artifacts/${artifact.id}/zip`;
  const got = await download(system, url, restHeaders(api));
  if (!got.ok) return refuse(`the artifact ${artifact.name}: ${got.words}`);
  return got;
}
