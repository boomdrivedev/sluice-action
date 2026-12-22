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

/** One system's archive of a release, or its path in the Nix store, checked by its SHA-256. */
export type SetupArchive = {
  /** The system it runs on, as sluice names it: `linux` or `macos`, and `x86_64` or `aarch64`. */
  readonly os: string;
  readonly arch: string;
  /** Of an archive's bytes, or of a store path's NAR, in lowercase hexadecimal. */
  readonly sha256: string;
} & (
  | {
      readonly kind: "url";
      readonly url: string;
      /** The archive's file name, the last segment of its address. */
      readonly file: string;
    }
  | { readonly kind: "store"; readonly storePath: string }
);

/** One release that a setup installs. */
export interface SetupRelease {
  readonly name: string;
  readonly version: string;
  readonly archives: readonly SetupArchive[];
}

/** One setup of the pool's chain. */
export interface NamedSetup {
  readonly name: string;
  /** The earlier setup of the chain that gives this one, which is then not installed. */
  readonly givenBy: string | undefined;
  /** Its releases, in the order of their install. */
  readonly installs: readonly SetupRelease[];
}

/** The pool's setup, as `sluice job setup --json` answers it. */
export interface PoolSetup {
  readonly pool: string;
  /** The pool's setups, in the order of their install; none where the pool names none. */
  readonly setup: readonly NamedSetup[];
}

const digestForm = /^[0-9a-f]{64}$/;
const fileForm = /^[A-Za-z0-9][A-Za-z0-9._+-]*$/;
const storePathForm = /^\/nix\/store\/[0-9a-z]{32}-[A-Za-z0-9+._?=-]+$/;

function isWord(value: unknown): value is string {
  return typeof value === "string" && value !== "";
}

const shown = (value: unknown) => JSON.stringify(value) ?? "missing";

/** The file name an https address ends in, or undefined where it is no such address. */
function fileOf(url: unknown): string | undefined {
  if (typeof url !== "string" || !URL.canParse(url)) return undefined;
  const { protocol, pathname } = new URL(url);
  const file = pathname.slice(pathname.lastIndexOf("/") + 1);
  return protocol === "https:" && fileForm.test(file) ? file : undefined;
}

function readArchive(value: unknown, what: string): Checked<SetupArchive> {
  if (!isObject(value)) return refuse(`${what} is not an object`);
  const { os, arch, sha256, url, store_path: storePath } = value;
  if (!isWord(os) || !isWord(arch)) return refuse(`${what} names no os and arch`);
  const which = `${what} for ${os} on ${arch}`;
  if (typeof sha256 !== "string" || !digestForm.test(sha256)) {
    return refuse(`${which} has no sha256 of 64 lowercase hexadecimal digits: ${shown(sha256)}`);
  }
  if ((url === undefined) === (storePath === undefined)) {
    return refuse(`${which} has ${url === undefined ? "neither" : "both"} a url and a store_path`);
  }
  if (url !== undefined) {
    const file = fileOf(url);
    if (typeof url !== "string" || file === undefined) {
      return refuse(`${which} has a url that is no https address of a file: ${shown(url)}`);
    }
    return accept({ os, arch, sha256, kind: "url", url, file });
  }
  if (typeof storePath !== "string" || !storePathForm.test(storePath)) {
    return refuse(
      `${which} has a store_path that is not one path right under /nix/store: ${shown(storePath)}`,
    );
  }
  return accept({ os, arch, sha256, kind: "store", storePath });
}

/** Reads each item of a list by one reader, refusing the list at the first item refused. */
function readEach<T>(items: readonly unknown[], read: (item: unknown) => Checked<T>): Checked<T[]> {
  const got: T[] = [];
  for (const item of items) {
    const one = read(item);
    if (!one.ok) return one;
    got.push(one.value);
  }
  return accept(got);
}

function readInstall(value: unknown, setup: string): Checked<SetupRelease> {
  if (!isObject(value) || !isWord(value.name) || !isWord(value.version)) {
    return refuse(`the setup ${setup} installs a release with no name and version`);
  }
  const { name, version } = value;
  const what = `the archive of ${name} ${version}`;
  if (!Array.isArray(value.archives)) return refuse(`${name} ${version} has no list of archives`);
  const archives = readEach(value.archives, (each) => readArchive(each, what));
  return archives.ok ? accept({ name, version, archives: archives.value }) : archives;
}

function readSetup(value: unknown): Checked<NamedSetup> {
  if (!isObject(value) || !isWord(value.name)) {
    return refuse(`its setup holds one that is not an object with a name: ${shown(value)}`);
  }
  const { name, given_by: givenBy } = value;
  if (givenBy !== null && !isWord(givenBy)) {
    return refuse(`the setup ${name}'s given_by is neither null nor a name: ${shown(givenBy)}`);
  }
  if (!Array.isArray(value.installs)) {
    return refuse(`the setup ${name} has no list of installs: ${shown(value.installs)}`);
  }
  const installs = readEach(value.installs, (each) => readInstall(each, name));
  if (!installs.ok) return installs;
  return accept({ name, givenBy: givenBy ?? undefined, installs: installs.value });
}

/**
 * Reads `sluice job setup --json`'s answer, which holds every fact of each
 * release: an exit other than 0 is refused naming the command, its exit
 * code and its standard error, and an answer of another form naming what
 * is wrong, what the command printed and its standard error. The addresses,
 * file names and store paths it answers are safe as a program's arguments.
 * A key it does not know, and each setup's `entering`, which `sluice job
 * run` runs, are ignored.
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
  if (!isWord(parsed.pool)) return refused("it names no pool");
  if (!Array.isArray(parsed.setup)) return refused("its setup is not a list");
  const setup = readEach(parsed.setup, readSetup);
  if (!setup.ok) return refused(setup.words);
  return accept({ pool: parsed.pool, setup: setup.value });
}
