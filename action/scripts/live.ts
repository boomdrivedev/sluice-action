// What the live checks share: a check's findings and words, the host as a
// runner would name it, and the checks action's System with the runner's
// files in the check's own folder. It imports nothing from node_modules.

import { access } from "node:fs/promises";
import { join } from "node:path";
import type { Checked } from "../src/checked.ts";
import { type Machine, machineFor } from "../src/machine.ts";
import { NodeSystem } from "../src/node-system.ts";
import type { Ran } from "../src/system.ts";

/** RUNNER_OS and RUNNER_ARCH, as a runner on this host would name them. */
const runnerOs: Record<string, string> = { linux: "Linux", darwin: "macOS" };
const runnerArch: Record<string, string> = { x64: "X64", arm64: "ARM64" };

/** A finding that fails the check, once the check has removed what it wrote. */
export class Finding extends Error {}

export function fail(words: string): never {
  throw new Finding(words);
}

export function must<T>(checked: Checked<T>): T {
  if (checked.ok) return checked.value;
  fail(checked.words);
}

export async function exists(path: string): Promise<boolean> {
  try {
    await access(path);
    return true;
  } catch {
    return false;
  }
}

/** Fails the check where a program exited other than 0, naming it and its words. */
export function passed(what: string, ran: Ran): Ran {
  if (ran.code === 0) return ran;
  fail(`${what} exited ${ran.code}: ${(ran.stderr || ran.stdout).trim()}`);
}

/** The host, as a runner on it would be. */
export function hostMachine(): Machine {
  return must(
    machineFor(
      runnerOs[process.platform] ?? process.platform,
      runnerArch[process.arch] ?? process.arch,
    ),
  );
}

/** The checks action's System, with the variables the check gives and the runner's files in its folder. */
export class LiveSystem extends NodeSystem {
  private readonly runner: Readonly<Record<string, string>>;
  constructor(folder: string, variables: Readonly<Record<string, string>>) {
    super();
    this.runner = {
      ...variables,
      GITHUB_ENV: join(folder, "github-env"),
      GITHUB_PATH: join(folder, "github-path"),
      GITHUB_STATE: join(folder, "github-state"),
    };
  }
  override environment(): Readonly<Record<string, string>> {
    return this.runner;
  }
}

/** Runs a check to its end, its finding, where it has one, the process's failure. */
export async function runCheck(name: string, check: () => Promise<void>): Promise<void> {
  try {
    await check();
  } catch (error) {
    if (!(error instanceof Finding)) throw error;
    console.error(`${name}: ${error.message}`);
    process.exitCode = 1;
  }
}
