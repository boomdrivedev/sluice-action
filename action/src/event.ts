// The run's event, which names what each action runs or signs: the
// actions read it from the event file, never from an input
// (sluice-runs-in-a-workflow-by-its-own-action). The checks action runs a
// workflow_dispatch's claimed run on its branch, or a pull_request's head
// for its base branch (claimed-run). An empty value counts as not named.

import { accept, type Checked, refuse } from "./checked.ts";
import { isCommit } from "./clone.ts";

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
