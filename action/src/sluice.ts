// The sluice commands the actions run, each in the action's own clone, as
// sluice's bolt sluice-runs-a-pool-by-its-own-action gives them: `sluice
// job setup` for the pool's setup, `sluice job run` and `sluice job
// release` on the run's own machine, and `sluice job sign`. The actions
// hold no sluice logic: they read no policy, no record and no report, and
// sluice answers each.

import { accept, type Checked, refuse } from "./checked.ts";
import { isObject } from "./event.ts";
import { exited } from "./install.ts";
import type { Ran } from "./system.ts";

/** What a pool's job runs or signs: a claimed run on its branch, or a head for its base on a system. */
export type Target =
  | { readonly kind: "claim"; readonly claim: string; readonly branch: string }
  | {
      readonly kind: "head";
      readonly head: string;
      readonly branch: string;
      readonly system: string;
    };

/**
 * Whether the run's machine is its own: a runner GitHub hosts, made for
 * this one run, and no other runner
 * (a-pools-runner-holds-the-sandbox-as-the-runs-own-machine).
 */
export function ownMachine(env: Readonly<Record<string, string>>): boolean {
  return env.RUNNER_ENVIRONMENT === "github-hosted";
}

function targetArgs(target: Target): string[] {
  return target.kind === "claim"
    ? ["--claim", target.claim, "--branch", target.branch]
    : ["--head", target.head, "--branch", target.branch, "--system", target.system];
}

/** `sluice job setup`: the claim's pool, or with no claim the branch's one pool on GitHub. */
export function setupArgs(target: Target): string[] {
  return [
    "job",
    "setup",
    "--branch",
    target.branch,
    ...(target.kind === "claim" ? ["--claim", target.claim] : []),
    "--json",
  ];
}

/** `sluice job run`, keeping its report in `out` and naming its checkout in `checkout`. */
export function runArgs(target: Target, out: string, checkout: string, own: boolean): string[] {
  return [
    "job",
    "run",
    ...targetArgs(target),
    "--out",
    out,
    "--checkout",
    checkout,
    ...(own ? ["--own-machine"] : []),
  ];
}

/** `sluice job release`, of the checkout `sluice job run` named, with the same machine. */
export function releaseArgs(checkout: string, out: string, own: boolean): string[] {
  return [
    "job",
    "release",
    "--checkout",
    checkout,
    "--out",
    out,
    ...(own ? ["--own-machine"] : []),
  ];
}

/** `sluice job sign`, of the report in `from`, writing the subjects and predicate to `out`. */
export function signArgs(target: Target, from: string, out: string): string[] {
  return ["job", "sign", ...targetArgs(target), "--from", from, "--out", out];
}

/** The pool's setup, as `sluice job setup --json` names it. */
export interface PoolSetup {
  readonly pool: string;
  /** The setup's names, in the order of their install. */
  readonly setup: readonly string[];
}

/**
 * Reads `sluice job setup --json`'s answer: an exit other than 0 is
 * refused naming the command, its exit code and its standard error, and
 * an answer of another form naming the command, its exit code, what it
 * printed and its standard error.
 */
export function readSetupAnswer(ran: Ran): Checked<PoolSetup> {
  if (ran.code !== 0) return refuse(exited("sluice job setup", ran));
  const refused = (why: string) =>
    refuse<PoolSetup>(
      `sluice job setup exited ${ran.code} and answered no {"pool":"<name>","setup":[...]}: ${why}: ${JSON.stringify(ran.stdout.trim())}, and its standard error: ${JSON.stringify(ran.stderr.trim())}`,
    );
  let parsed: unknown;
  try {
    parsed = JSON.parse(ran.stdout);
  } catch {
    return refused("it is not JSON");
  }
  if (!isObject(parsed)) return refused("it is not a JSON object");
  if (typeof parsed.pool !== "string" || parsed.pool === "") {
    return refused("it names no pool");
  }
  const setup = parsed.setup;
  if (!Array.isArray(setup) || !setup.every((name) => typeof name === "string" && name !== "")) {
    return refused("its setup is not a list of names");
  }
  return accept({ pool: parsed.pool, setup: setup as string[] });
}
