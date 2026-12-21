// The action's own clone of the run's repository: the job runs no step
// before the action's, so the action clones. `git init`, then the action
// writes the remote origin and `http.<server>/.extraheader` into the
// clone's .git/config itself, mode 0600, as actions/checkout leaves its
// clone, so the input token reaches git, and sluice's own fetches from
// origin, by the configuration and never by an argument. It fetches the
// one commit it runs at depth 1 with no tags and checks it out detached;
// the sign action fetches a pull request's head too (claimed-run). sluice
// fetches whatever else it reads from origin itself.

import { join } from "node:path";
import { accept, type Checked, refuse } from "./checked.ts";
import { exited } from "./install.ts";
import type { System } from "./system.ts";

export interface Repository {
  /** The forge's address, such as https://github.com. */
  readonly server: string;
  /** owner/name. */
  readonly repository: string;
}

const commitForm = /^[0-9a-f]{40}([0-9a-f]{24})?$/;

/** Whether a value names a commit by its full hash. */
export function isCommit(value: string): boolean {
  return commitForm.test(value);
}

const fullNameForm = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;

/** Whether a value names a repository as owner/name. */
export function isFullName(value: string): boolean {
  return fullNameForm.test(value);
}

/** Whether two owner/name are one repository: GitHub reads them regardless of case. */
export function sameRepository(one: string, other: string): boolean {
  return one.toLowerCase() === other.toLowerCase();
}

/** The run's repository, as the runner names it. */
export function readRepository(env: Readonly<Record<string, string>>): Checked<Repository> {
  const server = (env.GITHUB_SERVER_URL ?? "").replace(/\/+$/, "");
  const repository = env.GITHUB_REPOSITORY ?? "";
  if (!/^https?:\/\/[^\s/]+$/.test(server)) {
    return refuse(
      `the runner's GITHUB_SERVER_URL is not a forge's address: ${JSON.stringify(server)}`,
    );
  }
  if (!isFullName(repository)) {
    return refuse(
      `the runner's GITHUB_REPOSITORY is not owner/name: ${JSON.stringify(repository)}`,
    );
  }
  return accept({ server, repository });
}

/** What the clone holds: the commit checked out, and a further commit fetched. */
export interface ClonePlan {
  readonly checkout: string;
  readonly fetch?: string;
}

/**
 * The commits a clone takes, by the run's event: a dispatch's own commit,
 * a pull request's head rather than the merge commit the event names, and
 * for the sign action's workflow_run, its own commit with the triggering
 * run's head fetched beside it.
 */
export function clonePlan(eventName: string, sha: string, head: string | undefined): ClonePlan {
  if (eventName === "pull_request") return { checkout: head ?? sha };
  if (eventName === "workflow_run" && head !== undefined) return { checkout: sha, fetch: head };
  return { checkout: sha };
}

/** The header that authorizes git's fetches with the token, as actions/checkout writes it. */
export function authorization(token: string): string {
  return `AUTHORIZATION: basic ${Buffer.from(`x-access-token:${token}`, "utf8").toString("base64")}`;
}

/** The configuration the action adds to the clone's own: origin, and the token's header for its server. */
export function cloneConfig(repository: Repository, token: string): string {
  return [
    `[remote "origin"]`,
    `\turl = ${repository.server}/${repository.repository}`,
    `\tfetch = +refs/heads/*:refs/remotes/origin/*`,
    `[http "${repository.server}/"]`,
    `\textraheader = ${authorization(token)}`,
    "",
  ].join("\n");
}

/** git's variables: the program's, with no prompt for a credential. */
function gitEnv(env: Readonly<Record<string, string>>): Record<string, string> {
  return { ...env, GIT_TERMINAL_PROMPT: "0" };
}

async function git(
  system: System,
  args: readonly string[],
  env: Readonly<Record<string, string>>,
): Promise<Checked<undefined>> {
  const ran = await system.run("git", args, { env: gitEnv(env) });
  const verb = args[0] === "-C" ? args[2] : args[0];
  return ran.code === 0 ? accept(undefined) : refuse(exited(`git ${verb}`, ran));
}

/** Fetches one commit into the clone at depth 1, with no tags. */
export async function fetchCommit(
  system: System,
  folder: string,
  commit: string,
  env: Readonly<Record<string, string>>,
): Promise<Checked<undefined>> {
  return git(
    system,
    ["-C", folder, "fetch", "--quiet", "--depth", "1", "--no-tags", "origin", commit],
    env,
  );
}

/**
 * Clones the run's repository into the folder: the plan's commit checked
 * out detached, and its further commit fetched. `env` is the programs'
 * variables (variables.ts).
 */
export async function clone(
  system: System,
  repository: Repository,
  token: string,
  folder: string,
  plan: ClonePlan,
  env: Readonly<Record<string, string>>,
): Promise<Checked<string>> {
  const made = await git(system, ["init", "--quiet", folder], env);
  if (!made.ok) return made;
  const config = join(folder, ".git", "config");
  const own = (await system.readText(config)) ?? "";
  await system.writeFile(
    config,
    `${own}${own === "" || own.endsWith("\n") ? "" : "\n"}${cloneConfig(repository, token)}`,
    0o600,
  );
  const fetched = await fetchCommit(system, folder, plan.checkout, env);
  if (!fetched.ok) return fetched;
  const checkedOut = await git(
    system,
    ["-C", folder, "checkout", "--quiet", "--detach", plan.checkout],
    env,
  );
  if (!checkedOut.ok) return checkedOut;
  if (plan.fetch !== undefined) {
    const head = await fetchCommit(system, folder, plan.fetch, env);
    if (!head.ok) return head;
  }
  return accept(folder);
}
