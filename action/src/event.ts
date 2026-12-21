// The run's event, which names what each action runs or signs: the
// actions read it from the event file, never from an input
// (sluice-runs-in-a-workflow-by-its-own-action). The checks action runs a
// workflow_dispatch's claimed run on its branch, or a pull_request's head
// for its base branch (claimed-run). An empty value counts as not named.

import { accept, type Checked, refuse } from "./checked.ts";
import { isCommit, isFullName } from "./clone.ts";

/** What the checks action runs. */
export type ChecksEvent =
  | {
      readonly kind: "dispatch";
      /** The claim the pool's job runs under, `pool/<pool>/<n>`. */
      readonly claim: string;
      /** The branch the run's combination lands on. */
      readonly branch: string;
    }
  | {
      readonly kind: "pull_request";
      /** The pull request's head commit. */
      readonly head: string;
      /** The branch the head lands on. */
      readonly base: string;
    };

type Json = Record<string, unknown>;

export function isObject(value: unknown): value is Json {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

// One word that sluice reads as a value, never as a flag: no whitespace,
// no control character, and no leading -.
const word = /^[^\s\p{Cc}-][^\s\p{Cc}]*$/u;

/** A value of the event that names one word, refused naming where it stands; undefined where empty. */
export function eventWord(value: unknown, where: string): Checked<string | undefined> {
  if (value === undefined || value === null || value === "") return accept(undefined);
  if (typeof value !== "string") {
    return refuse(`${where} is not text: ${JSON.stringify(value)}`);
  }
  if (!word.test(value)) {
    return refuse(
      `${where} is not one word: it holds whitespace or a control character, or begins with -: ${JSON.stringify(value)}`,
    );
  }
  return accept(value);
}

/** The event file as JSON, refused where it is not there or is not an object. */
export function eventFile(text: string | undefined): Checked<Json> {
  if (text === undefined) {
    return refuse("the run's event file, which GITHUB_EVENT_PATH names, is not there");
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch (error) {
    return refuse(`the run's event file is not JSON: ${(error as Error).message}`);
  }
  if (!isObject(parsed)) return refuse("the run's event file is not a JSON object");
  return accept(parsed);
}

/** The event's name as a refusal says it. */
export function eventNamed(eventName: string | undefined): string {
  return eventName === undefined || eventName === "" ? "not named" : eventName;
}

/** A dispatch's claim and branch, from the event file's inputs. */
export function readDispatch(
  event: Json,
): Checked<{ readonly claim: string; readonly branch: string }> {
  const inputs = isObject(event.inputs) ? event.inputs : {};
  const claim = eventWord(inputs.claim, "the dispatch's input claim");
  if (!claim.ok) return claim;
  if (claim.value === undefined) {
    return refuse("the dispatch names no claim: its input claim is empty");
  }
  const branch = eventWord(inputs.branch, "the dispatch's input branch");
  if (!branch.ok) return branch;
  if (branch.value === undefined) {
    return refuse("the dispatch names no branch: its input branch is empty");
  }
  return accept({ claim: claim.value, branch: branch.value });
}

/** Reads what the checks action runs from the event's name and the event file's text. */
export function readChecksEvent(
  eventName: string | undefined,
  eventText: string | undefined,
): Checked<ChecksEvent> {
  if (eventName !== "workflow_dispatch" && eventName !== "pull_request") {
    return refuse(
      `the checks action runs in a workflow_dispatch or a pull_request, and this run's event is ${eventNamed(eventName)}`,
    );
  }
  const event = eventFile(eventText);
  if (!event.ok) return event;
  if (eventName === "workflow_dispatch") {
    const dispatch = readDispatch(event.value);
    if (!dispatch.ok) return dispatch;
    return accept({ kind: "dispatch", ...dispatch.value });
  }
  const pull = isObject(event.value.pull_request) ? event.value.pull_request : undefined;
  if (pull === undefined) return refuse("the pull_request event names no pull request");
  const head = isObject(pull.head) ? pull.head.sha : undefined;
  if (typeof head !== "string" || !isCommit(head)) {
    return refuse(`the pull request's head is not a commit: ${JSON.stringify(head) ?? "missing"}`);
  }
  const base = eventWord(
    isObject(pull.base) ? pull.base.ref : undefined,
    "the pull request's base",
  );
  if (!base.ok) return base;
  if (base.value === undefined) return refuse("the pull request names no base branch");
  return accept({ kind: "pull_request", head, base: base.value });
}

/** The repository's visibility, which picks the Sigstore instance GitHub uses for it. */
export type Visibility = "public" | "private" | "internal";

/** What the sign action signs. */
export type SignEvent =
  | {
      readonly kind: "dispatch";
      readonly claim: string;
      readonly branch: string;
      readonly visibility: Visibility;
    }
  | {
      readonly kind: "workflow_run";
      /** The triggering sluice-pr run's id, whose artifacts hold each system's report. */
      readonly run: string;
      /** The head the triggering run ran. */
      readonly head: string;
      /** The branch the head is on, in its head repository. */
      readonly headBranch: string;
      /** The repository the head is on, owner/name: another than the run's is a fork. */
      readonly headRepository: string;
      readonly visibility: Visibility;
    };

function readVisibility(event: Json): Checked<Visibility> {
  const visibility = isObject(event.repository) ? event.repository.visibility : undefined;
  if (visibility === "public" || visibility === "private" || visibility === "internal") {
    return accept(visibility);
  }
  return refuse(
    `the event's repository.visibility is not public, private or internal: ${JSON.stringify(visibility) ?? "missing"}`,
  );
}

/**
 * Reads what the sign action signs from the event's name and the event
 * file's text: a dispatch's claimed run, or a workflow_run's head on each
 * system, with the branch and the repository GitHub names it on. The
 * event's pull_requests are never read: GitHub empties them once the pull
 * request closes, so the head's base comes from GitHub's API (pulls.ts).
 */
export function readSignEvent(
  eventName: string | undefined,
  eventText: string | undefined,
): Checked<SignEvent> {
  if (eventName !== "workflow_dispatch" && eventName !== "workflow_run") {
    return refuse(
      `the sign action runs in a workflow_dispatch or a workflow_run, and this run's event is ${eventNamed(eventName)}`,
    );
  }
  const event = eventFile(eventText);
  if (!event.ok) return event;
  if (eventName === "workflow_dispatch") {
    const dispatch = readDispatch(event.value);
    if (!dispatch.ok) return dispatch;
    const visibility = readVisibility(event.value);
    if (!visibility.ok) return visibility;
    return accept({ kind: "dispatch", ...dispatch.value, visibility: visibility.value });
  }
  const run = isObject(event.value.workflow_run) ? event.value.workflow_run : undefined;
  if (run === undefined) return refuse("the workflow_run event names no workflow run");
  if (typeof run.id !== "number" || !Number.isSafeInteger(run.id) || run.id <= 0) {
    return refuse(
      `the workflow run's id is not a run's id: ${JSON.stringify(run.id) ?? "missing"}`,
    );
  }
  if (typeof run.head_sha !== "string" || !isCommit(run.head_sha)) {
    return refuse(
      `the workflow run's head_sha is not a commit: ${JSON.stringify(run.head_sha) ?? "missing"}`,
    );
  }
  const headBranch = eventWord(run.head_branch, "the workflow run's head_branch");
  if (!headBranch.ok) return headBranch;
  if (headBranch.value === undefined) {
    return refuse("the workflow run names no head branch: its head_branch is empty");
  }
  const headRepository = isObject(run.head_repository) ? run.head_repository.full_name : undefined;
  if (typeof headRepository !== "string" || !isFullName(headRepository)) {
    return refuse(
      `the workflow run's head_repository.full_name is not owner/name: ${JSON.stringify(headRepository) ?? "missing"}`,
    );
  }
  const visibility = readVisibility(event.value);
  if (!visibility.ok) return visibility;
  return accept({
    kind: "workflow_run",
    run: String(run.id),
    head: run.head_sha,
    headBranch: headBranch.value,
    headRepository,
    visibility: visibility.value,
  });
}

/** Where the job asks for its identity token: the runner's request address and its bearer token. */
export interface IdentityRequest {
  readonly url: string;
  readonly token: string;
}

/** The job's identity token request, refused where the job grants no id-token: write. */
export function readIdentityRequest(
  env: Readonly<Record<string, string>>,
): Checked<IdentityRequest> {
  for (const name of ["ACTIONS_ID_TOKEN_REQUEST_URL", "ACTIONS_ID_TOKEN_REQUEST_TOKEN"]) {
    if ((env[name] ?? "") === "") {
      return refuse(
        `the job grants no identity token: ${name} is not set, so the sign job needs the permission id-token: write`,
      );
    }
  }
  return accept({
    url: env.ACTIONS_ID_TOKEN_REQUEST_URL ?? "",
    token: env.ACTIONS_ID_TOKEN_REQUEST_TOKEN ?? "",
  });
}
