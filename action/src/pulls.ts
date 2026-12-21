// The base a sluice-pr run's head lands on, learned from GitHub's own list
// of the head commit's pull requests, which holds a closed pull request as
// well as an open one: the event's pull_requests is empty once the pull
// request closes, and a head signed under no base counts under no key
// (a-pull-requests-head-run-counts-by-its-key). Only the pull requests
// whose head is the run's head branch of its head repository count, and
// they name one base, or the head has none and nothing of it is signed.
// Nothing of it comes from an artifact, which the pull request's code
// could write.

import { type Api, restHeaders, said } from "./artifact.ts";
import { accept, type Checked, refuse } from "./checked.ts";
import { sameRepository } from "./clone.ts";
import { eventWord, isObject } from "./event.ts";
import { type Answered, type System, succeeded } from "./system.ts";

/** The head whose base is asked: its commit, and the branch and repository GitHub names it on. */
export interface Head {
  readonly head: string;
  readonly headBranch: string;
  readonly headRepository: string;
}

/** A list of words joined as prose: a, b and c. */
function listed(words: readonly string[]): string {
  return words.length < 2 ? words.join("") : `${words.slice(0, -1).join(", ")} and ${words.at(-1)}`;
}

/** The one base of the pull requests whose head is the head's branch of its repository. */
export function baseOf(pulls: readonly unknown[], of: Head): Checked<string> {
  const what = `the head ${of.head} on the branch ${of.headBranch} of ${of.headRepository}`;
  const bases = new Map<string, string[]>();
  for (const pull of pulls) {
    if (!isObject(pull) || !isObject(pull.head)) continue;
    const repository = isObject(pull.head.repo) ? pull.head.repo.full_name : undefined;
    if (pull.head.ref !== of.headBranch) continue;
    if (typeof repository !== "string" || !sameRepository(repository, of.headRepository)) continue;
    const number = typeof pull.number === "number" ? `#${pull.number}` : "with no number";
    const base = eventWord(
      isObject(pull.base) ? pull.base.ref : undefined,
      `the base of the pull request ${number}`,
    );
    if (!base.ok) return base;
    if (base.value === undefined) {
      return refuse(`the pull request ${number} of ${what} names no base branch`);
    }
    bases.set(base.value, [...(bases.get(base.value) ?? []), number]);
  }
  const named = [...bases.keys()];
  if (named.length === 0) {
    return refuse(
      `GitHub lists no pull request of ${what}, so the head has no base to sign it for, and sluice-action signs nothing of it`,
    );
  }
  if (named.length > 1) {
    const each = named.map((base) => `${base} (${listed(bases.get(base) ?? [])})`);
    return refuse(
      `GitHub lists pull requests of ${what} onto ${named.length} bases, ${listed(each)}, so the head has no one base to sign it for, and sluice-action signs nothing of it`,
    );
  }
  return accept(named[0] ?? "");
}

/** An answer's JSON array, or undefined where it holds none. */
function arrayOf(answered: Answered): unknown[] | undefined {
  if (!answered.reached) return undefined;
  try {
    const parsed: unknown = JSON.parse(new TextDecoder().decode(answered.bytes));
    return Array.isArray(parsed) ? parsed : undefined;
  } catch {
    return undefined;
  }
}

/**
 * The head's base, from GitHub's list of its commit's pull requests,
 * `GET /repos/{repository}/commits/{head}/pulls`, read with the input
 * token, which needs pull-requests: read.
 */
export async function readBase(system: System, api: Api, of: Head): Promise<Checked<string>> {
  const pulls: unknown[] = [];
  for (let page = 1; ; page += 1) {
    const query = new URLSearchParams({ per_page: "100", page: String(page) });
    const url = `${api.url}/repos/${api.repository}/commits/${of.head}/pulls?${query}`;
    const answered = await system.request({ method: "GET", url, headers: restHeaders(api) });
    const items = arrayOf(answered);
    if (!succeeded(answered) || items === undefined) {
      const needs =
        answered.reached && answered.status === 403
          ? "; the sign job's token needs the permission pull-requests: read"
          : "";
      return refuse(
        `the list of the pull requests of the head ${of.head} answered ${said(answered)}${needs}, and sluice-action signs nothing of it`,
      );
    }
    pulls.push(...items);
    if (items.length < 100) break;
  }
  return baseOf(pulls, of);
}
