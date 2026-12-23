// One folder for each run, under $RUNNER_TEMP with mode 0700, which holds
// every file the action writes: sluice, proto's home, Nix's release and
// profile, the clone, the run's report and its checkout file, or the sign action's reports and
// signatures. The main step saves its path and the run's facts to
// $GITHUB_STATE as it goes; the post step, which the runner runs after
// every other step whatever they came to, reads them back from STATE_* and
// removes the folder, so nothing the action wrote outlives the job. The
// one thing outside it is /nix, the store of a Nix that the run installed,
// which the state names too.

import { join } from "node:path";
import { accept, type Checked, refuse } from "./checked.ts";
import type { System } from "./system.ts";
import type { SetupEnvironment } from "./variables.ts";
import { fileCommand, warning } from "./workflow.ts";

/** The names the main step saves to $GITHUB_STATE, which the post step reads as STATE_<name>. */
export const stateNames = {
  /** The run's folder. */
  folder: "folder",
  /** The installed sluice, saved once it is installed. */
  sluice: "sluice",
  /** The artifact the run's report is kept as. */
  artifact: "artifact",
  /** Whether `sluice job run` was given --own-machine: `true` or `false`. */
  ownMachine: "own_machine",
  /** The setups' folders in the order of PATH, one to a line, once every setup is installed. */
  path: "path",
  /** The run's proto home, once every setup is installed, where the pool names proto. */
  protoHome: "proto_home",
  /** `true` from before Nix's installer starts: /nix is the run's own. */
  nix: "nix",
} as const;

const prefix = "sluice-action-";

export interface RunFolder {
  readonly root: string;
  /** sluice, wt-submit and, for a release, sluice.version. */
  readonly bin: string;
  /** PROTO_HOME: bin/proto, bin/proto-shim, shims/, tools/. */
  readonly proto: string;
  /** Nix's archive, its release/ as extracted, and the home/ its profile is in. */
  readonly nix: string;
  /** The repository, sluice's working folder. */
  readonly clone: string;
  /** `sluice job run --out`, the report, or a failed setup's `step` and `why`. */
  readonly out: string;
  /** `sluice job run --checkout`, the file that names the checkout. */
  readonly checkout: string;
}

export function layout(root: string): RunFolder {
  return {
    root,
    bin: join(root, "bin"),
    proto: join(root, "proto"),
    nix: join(root, "nix"),
    clone: join(root, "clone"),
    out: join(root, "out"),
    checkout: join(root, "checkout"),
  };
}

/** Saves one fact of the run for the post step. */
export async function saveState(system: System, name: string, value: string): Promise<void> {
  const state = system.environment().GITHUB_STATE ?? "";
  await system.appendFile(state, fileCommand(name, value));
}

/** Saves what the pool's setups give, for the post step's `sluice job release`. */
export async function saveSetup(system: System, setup: SetupEnvironment): Promise<void> {
  if (setup.path.length > 0) await saveState(system, stateNames.path, setup.path.join("\n"));
  if (setup.protoHome !== undefined) {
    await saveState(system, stateNames.protoHome, setup.protoHome);
  }
}

/** The runner's files and folder that the run needs, refused where the runner gives none. */
export function checkRunner(env: Readonly<Record<string, string>>): Checked<undefined> {
  if ((env.RUNNER_TEMP ?? "") === "") {
    return refuse("the runner gives no RUNNER_TEMP, the folder a run's files go in");
  }
  if ((env.GITHUB_STATE ?? "") === "") {
    return refuse("the runner gives no GITHUB_STATE, which the post step reads");
  }
  return accept(undefined);
}

/** Makes the run's folder under $RUNNER_TEMP, and saves its path for the post step. */
export async function makeRunFolder(system: System): Promise<Checked<RunFolder>> {
  const env = system.environment();
  const runner = checkRunner(env);
  if (!runner.ok) return runner;
  const root = await system.makeUniqueFolder(env.RUNNER_TEMP ?? "", prefix);
  await saveState(system, stateNames.folder, root);
  return accept(layout(root));
}

/**
 * Hands over a setup that failed with these words, in the run's --out
 * folder and in the form `sluice job run` writes, so sluice reads the run
 * as one that could not start. `why` goes last, since sluice reads the
 * folder by it: a hand-over cut short reads as lost.
 */
export async function handOverSetup(
  system: System,
  folder: RunFolder,
  words: string,
): Promise<void> {
  await system.makeFolder(folder.out, 0o700);
  await system.writeFile(join(folder.out, "step"), "setup", 0o600);
  await system.writeFile(join(folder.out, "why"), `could not start: ${words}`, 0o600);
}

/** What the main step saved for the post step. */
export interface RunState {
  readonly folder: RunFolder;
  /** The installed sluice; undefined where the main step installed none. */
  readonly sluice: string | undefined;
  /** The artifact the report is kept as; undefined where none was named. */
  readonly artifact: string | undefined;
  readonly ownMachine: boolean;
  /** What the pool's setups gave `sluice job run`, for `sluice job release`. */
  readonly setup: SetupEnvironment;
  /** Whether /nix is the run's own, whole or half made. */
  readonly nix: boolean;
}

/** Whether a path is a folder the main step made: one of the action's own, right under $RUNNER_TEMP. */
function isRunFolder(root: string, temp: string): boolean {
  return (
    temp !== "" && root.startsWith(join(temp, prefix)) && !root.slice(temp.length + 1).includes("/")
  );
}

/**
 * Reads what the main step saved, from STATE_*: undefined where it saved
 * no folder, and refused where the folder is not the action's own.
 */
export function readRunState(env: Readonly<Record<string, string>>): Checked<RunState | undefined> {
  const state = (name: string) => {
    const value = env[`STATE_${name}`] ?? "";
    return value === "" ? undefined : value;
  };
  const root = state(stateNames.folder);
  if (root === undefined) return accept(undefined);
  const temp = env.RUNNER_TEMP ?? "";
  if (!isRunFolder(root, temp)) {
    return refuse(
      `the step's state names the folder ${root}, which is not one of sluice-action's own under ${temp === "" ? "RUNNER_TEMP" : temp}`,
    );
  }
  return accept({
    folder: layout(root),
    sluice: state(stateNames.sluice),
    artifact: state(stateNames.artifact),
    ownMachine: state(stateNames.ownMachine) === "true",
    setup: {
      path: state(stateNames.path)?.split("\n") ?? [],
      protoHome: state(stateNames.protoHome),
    },
    nix: state(stateNames.nix) === "true",
  });
}

/** Removes the run's folder where the state names one of the action's own. */
export async function removeRunFolder(system: System): Promise<void> {
  const read = readRunState(system.environment());
  if (!read.ok) {
    system.print(warning(`sluice-action removes no folder: ${read.words}`));
    return;
  }
  if (read.value !== undefined) await system.removeFolder(read.value.folder.root);
}
