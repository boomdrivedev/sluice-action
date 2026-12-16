// What each program the actions run sees: the runner's variables less the
// action's inputs (INPUT_*), its state (STATE_*), the runner's runtime
// token and its results, cache and runtime addresses, and the identity
// token request. The runner hands those to an action's process and to no
// `run:` step, so no check and no program of the sign job can save a cache
// entry, keep an artifact or ask for the job's identity
// (a-launched-run-runs-in-one-job-and-is-signed-in-another). Every sluice
// command finds the run's own sluice first on its PATH, and where the
// pool's setup is installed, proto's home and folders.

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

/** The folders a program finds first on its PATH. */
export interface Folders {
  /** The run's bin/, which holds sluice. */
  readonly bin?: string;
  /** The run's proto home, where the pool's setup is installed. */
  readonly proto?: string;
}

/** proto's folders on PATH, in the order proto's own activation writes them. */
export function protoPath(proto: string): string[] {
  return [join(proto, "shims"), join(proto, "bin")];
}

/**
 * The variables a program runs with: the runner's, less each withheld,
 * with the run's bin/ first on PATH, then, where proto is installed,
 * PROTO_HOME's shims and bin, then the runner's PATH.
 */
export function programVariables(
  runner: Readonly<Record<string, string>>,
  folders: Folders = {},
): Record<string, string> {
  const env: Record<string, string> = {};
  for (const [name, value] of Object.entries(runner)) {
    if (!isWithheld(name)) env[name] = value;
  }
  const first = [
    ...(folders.bin === undefined ? [] : [folders.bin]),
    ...(folders.proto === undefined ? [] : protoPath(folders.proto)),
  ];
  if (folders.proto !== undefined) env.PROTO_HOME = folders.proto;
  const path = runner.PATH ?? "";
  if (first.length > 0 || path !== "") {
    env.PATH = [...first, ...(path === "" ? [] : [path])].join(":");
  }
  return env;
}
