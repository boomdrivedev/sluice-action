// What each program the actions run sees: the runner's variables less the
// action's inputs (INPUT_*), its state (STATE_*), the runner's runtime
// token and its results, cache and runtime addresses, and the identity
// token request. The runner hands those to an action's process and to no
// `run:` step, so no check and no program of the sign job can save a cache
// entry, keep an artifact or ask for the job's identity
// (a-launched-run-runs-in-one-job-and-is-signed-in-another). Every sluice
// command finds the run's own sluice first on its PATH, then the folders
// of each setup that the pool names, and proto's home where it names proto.

import { join } from "node:path";

/** The runner's variables that no program is given, beside INPUT_* and STATE_*. */
export const withheld: readonly string[] = [
  "ACTIONS_RUNTIME_TOKEN",
  "ACTIONS_RUNTIME_URL",
  "ACTIONS_RESULTS_URL",
  "ACTIONS_CACHE_URL",
  "ACTIONS_CACHE_SERVICE_V2",
  "ACTIONS_ID_TOKEN_REQUEST_URL",
  "ACTIONS_ID_TOKEN_REQUEST_TOKEN",
];

/** Whether a variable of the runner's is withheld from every program. */
export function isWithheld(name: string): boolean {
  return name.startsWith("INPUT_") || name.startsWith("STATE_") || withheld.includes(name);
}

/** What the pool's setups give a program. */
export interface SetupEnvironment {
  /** The setups' folders, in the order of PATH: the latest setup's first. */
  readonly path: readonly string[];
  /** The run's proto home, where the pool names proto. */
  readonly protoHome?: string | undefined;
}

/** The environment of a pool that names no setup: the job's own. */
export const noSetup: SetupEnvironment = { path: [] };

/** What a program finds before the runner's own PATH. */
export interface Folders extends Partial<SetupEnvironment> {
  /** The run's bin/, which holds sluice. */
  readonly bin?: string;
}

/** proto's folders on PATH, in the order proto's own activation writes them. */
export function protoPath(proto: string): string[] {
  return [join(proto, "shims"), join(proto, "bin")];
}

/**
 * The variables a program runs with: the runner's, less each withheld,
 * with the run's bin/ first on PATH, then the setups' folders in their
 * order, then the runner's PATH, and the setups' PROTO_HOME where they
 * give one.
 */
export function programVariables(
  runner: Readonly<Record<string, string>>,
  folders: Folders = {},
): Record<string, string> {
  const env: Record<string, string> = {};
  for (const [name, value] of Object.entries(runner)) {
    if (!isWithheld(name)) env[name] = value;
  }
  const first = [...(folders.bin === undefined ? [] : [folders.bin]), ...(folders.path ?? [])];
  if (folders.protoHome !== undefined) env.PROTO_HOME = folders.protoHome;
  const path = runner.PATH ?? "";
  if (first.length > 0 || path !== "") {
    env.PATH = [...first, ...(path === "" ? [] : [path])].join(":");
  }
  return env;
}
