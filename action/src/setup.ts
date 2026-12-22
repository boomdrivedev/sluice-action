// The setups that the claimed run's pool names for its machines, installed
// from the answer of `sluice job setup` (pool-setup;
// a-pool-names-the-setup-of-its-machines). The answer holds every version,
// address and digest; this module knows only how to install one: proto's
// archive, Nix's archive by its own installer, and a path of the Nix store
// by the Nix before it. One pass over the whole answer refuses what the
// action cannot install before the first download. Then each setup is
// installed in the chain's order, its programs run with what the earlier
// ones gave, and checked by its SHA-256. Only once every one is checked
// does the chain reach the job, by $GITHUB_ENV and $GITHUB_PATH. The
// action enters no setup and runs no proto command: `sluice job run`
// enters the chain in the checkout, and sluice's equipping installs the
// checkout's .prototools pins.

import { join } from "node:path";
import { accept, type Checked, refuse } from "./checked.ts";
import { download } from "./download.ts";
import { type RunFolder, saveState, stateNames } from "./folder.ts";
import { exited, sha256 } from "./install.ts";
import type { Machine } from "./machine.ts";
import type { NamedSetup, SetupArchive, SetupRelease } from "./sluice.ts";
import type { System } from "./system.ts";
import { noSetup, programVariables, protoPath, type SetupEnvironment } from "./variables.ts";
import { fileCommand, pathCommand } from "./workflow.ts";

type Variables = Readonly<Record<string, string>>;
type UrlArchive = Extract<SetupArchive, { kind: "url" }>;
type StoreArchive = Extract<SetupArchive, { kind: "store" }>;

/** Nix's one store, outside the run's folder. */
export const nixFolder = "/nix";

/** The one cache a store path is taken from, and the key that signs its paths. */
const nixCache = "https://cache.nixos.org";
const nixCacheKey = "cache.nixos.org-1:6NCHdD59X431o0gWypbMrAURkbJ16ZPMQFGspcDShjY=";

/** A release to install from its archive for the runner. */
interface FromUrl {
  readonly release: SetupRelease;
  readonly archive: UrlArchive;
}

/** A release to install from its path in the Nix store for the runner. */
interface FromStore {
  readonly release: SetupRelease;
  readonly archive: StoreArchive;
}

/** One release to install, and the way to install it. */
type Planned =
  | ({ readonly how: "proto" } & FromUrl)
  | ({ readonly how: "nix" } & FromUrl)
  | ({ readonly how: "store" } & FromStore);

/** A setup of the chain with what it installs: nothing where an earlier setup gives it. */
interface PlannedSetup {
  readonly name: string;
  readonly installs: readonly Planned[];
}

/**
 * Plans the install of each setup on the runner's machine, refusing the
 * first that the action cannot install: a release with no archive for the
 * runner's system, an archive of a release other than proto or nix, nix or
 * a store path on a runner other than Linux, and a store path with no Nix
 * installed before it.
 */
export function planSetups(
  setups: readonly NamedSetup[],
  machine: Machine,
): Checked<readonly PlannedSetup[]> {
  const runner = `this runner is ${machine.system} on ${machine.arch}`;
  let nix = false;
  const plan: PlannedSetup[] = [];
  for (const setup of setups) {
    const installs: Planned[] = [];
    for (const release of setup.givenBy === undefined ? setup.installs : []) {
      const { name, version } = release;
      const what = `the setup ${setup.name} installs ${name} ${version}`;
      const archive = release.archives.find(
        (each) => each.os === machine.answer.os && each.arch === machine.answer.arch,
      );
      if (archive === undefined) {
        return refuse(
          `${what}, and sluice job setup names no archive of it for this system: ${runner}`,
        );
      }
      if (archive.kind === "url" && name !== "proto" && name !== "nix") {
        return refuse(
          `${what} from an archive, and sluice-action installs the archives of proto and nix alone: ${runner}`,
        );
      }
      if ((archive.kind === "store" || name === "nix") && machine.system !== "Linux") {
        return refuse(`${what}, which sluice-action installs on Linux alone: ${runner}`);
      }
      if (archive.kind === "store") {
        if (!nix) {
          return refuse(`${what} from the Nix store, and no setup installs nix first: ${runner}`);
        }
        installs.push({ how: "store", release, archive });
      } else {
        nix ||= name === "nix";
        installs.push({ how: name === "nix" ? "nix" : "proto", release, archive });
      }
    }
    plan.push({ name: setup.name, installs });
  }
  return accept(plan);
}

/** Refuses a runner that holds a /nix already, which would not be the answer's release. */
async function checkNoNix(system: System, env: Variables): Promise<Checked<undefined>> {
  const there = await system.run("test", ["-e", nixFolder], { env });
  if (there.code === 1) return accept(undefined);
  if (there.code !== 0) return refuse(exited(`test -e ${nixFolder}`, there));
  return refuse(
    `the pool's setup installs nix, and this runner already holds ${nixFolder}, which sluice-action neither uses nor removes`,
  );
}

function differs(what: string, got: string, archive: SetupArchive): string {
  return `${what} has the SHA-256 ${got}, and sluice job setup names ${archive.sha256}`;
}

/** Downloads a release's archive into a folder of the run's, once its SHA-256 is the answer's, and answers its path. */
async function fetchArchive(
  system: System,
  release: SetupRelease,
  archive: UrlArchive,
  folder: string,
): Promise<Checked<string>> {
  const { name, version } = release;
  system.print(`sluice-action installs ${name} ${version} from ${archive.url}`);
  const fetched = await download(system, archive.url);
  if (!fetched.ok) return fetched;
  const got = sha256(fetched.value);
  if (got !== archive.sha256) {
    const what = `${archive.file} of ${name} ${version}, as downloaded,`;
    return refuse(`${differs(what, got, archive)}, so nothing of it is extracted`);
  }
  await system.makeFolder(folder, 0o700);
  const path = join(folder, archive.file);
  await system.writeFile(path, fetched.value, 0o600);
  return accept(path);
}

/** Puts a setup's folders before the earlier setups', each folder once. */
function before(folders: readonly string[], setup: SetupEnvironment): readonly string[] {
  return [...folders, ...setup.path.filter((each) => !folders.includes(each))];
}

/** The run's proto home and its folders, for a proto installed there or one that an earlier setup gives. */
function withProto(home: string, setup: SetupEnvironment): SetupEnvironment {
  return { path: before(protoPath(home), setup), protoHome: home };
}

/** Installs proto: `proto` and `proto-shim` of its archive, in the bin/ of the run's proto home. */
async function installProto(
  system: System,
  { release, archive }: FromUrl,
  home: string,
  env: Variables,
  setup: SetupEnvironment,
): Promise<Checked<SetupEnvironment>> {
  const path = await fetchArchive(system, release, archive, home);
  if (!path.ok) return path;
  const bin = join(home, "bin");
  await system.makeFolder(bin, 0o700);
  const inner = archive.file.replace(/\.tar\.xz$/, "");
  const tar = await system.run(
    "tar",
    [
      "-xJf",
      path.value,
      "-C",
      bin,
      "--strip-components=1",
      `${inner}/proto`,
      `${inner}/proto-shim`,
    ],
    { env: programVariables(env, setup) },
  );
  if (tar.code !== 0) return refuse(exited(`tar's extraction of ${archive.file}`, tar));
  return accept(withProto(home, setup));
}

/**
 * The variables of Nix's own programs: no NIX_ variable of the runner's,
 * whose settings would be Nix's, and a HOME of the run's, with no XDG_
 * folder of the runner's, so that Nix keeps nothing in the runner's home.
 */
function nixVariables(env: Variables, setup: SetupEnvironment, home: string) {
  const kept = Object.entries(programVariables(env, setup)).filter(
    ([name]) => !name.startsWith("NIX_") && !name.startsWith("XDG_"),
  );
  return { ...Object.fromEntries(kept), HOME: home };
}

/** The HOME of Nix's programs, which holds the profile that the installer links. */
function nixHome(folder: RunFolder): string {
  return join(folder.nix, "home");
}

/**
 * Installs Nix for the runner's user by the release's own installer, which
 * makes /nix with sudo, with no daemon, no channel and no change to a
 * shell profile. The state says that /nix is the run's before the
 * installer starts, so the post step removes a half-made one too.
 */
async function installNix(
  system: System,
  { release, archive }: FromUrl,
  folder: RunFolder,
  env: Variables,
  setup: SetupEnvironment,
): Promise<Checked<SetupEnvironment>> {
  const path = await fetchArchive(system, release, archive, folder.nix);
  if (!path.ok) return path;
  const extracted = join(folder.nix, "release");
  const home = nixHome(folder);
  await system.makeFolder(extracted, 0o700);
  await system.makeFolder(home, 0o700);
  const tar = await system.run(
    "tar",
    ["-xJf", path.value, "-C", extracted, "--strip-components=1"],
    { env: programVariables(env, setup) },
  );
  if (tar.code !== 0) return refuse(exited(`tar's extraction of ${archive.file}`, tar));
  await saveState(system, stateNames.nix, "true");
  const installed = await system.run(
    join(extracted, "install"),
    ["--no-daemon", "--no-channel-add", "--no-modify-profile"],
    { env: nixVariables(env, setup, home) },
  );
  if (installed.code !== 0) {
    return refuse(exited(`the installer of nix ${release.version}`, installed));
  }
  return accept({ ...setup, path: before([join(home, ".nix-profile", "bin")], setup) });
}

/**
 * Installs a store path with the chain's Nix: from cache.nixos.org alone,
 * only where that cache's key signed it, by options that win over every
 * settings file of the runner's, and then only where the SHA-256 of its
 * NAR is the answer's.
 */
async function installStorePath(
  system: System,
  { release, archive }: FromStore,
  folder: RunFolder,
  env: Variables,
  setup: SetupEnvironment,
): Promise<Checked<SetupEnvironment>> {
  const { storePath } = archive;
  const { name, version } = release;
  system.print(`sluice-action installs ${name} ${version} from ${nixCache}, as ${storePath}`);
  const options = { env: nixVariables(env, setup, nixHome(folder)) };
  const realised = await system.run(
    "nix-store",
    [
      "--realise",
      storePath,
      "--option",
      "substituters",
      nixCache,
      "--option",
      "trusted-public-keys",
      nixCacheKey,
      "--option",
      "require-sigs",
      "true",
    ],
    options,
  );
  if (realised.code !== 0) return refuse(exited(`nix-store --realise ${storePath}`, realised));
  const queried = await system.run("nix-store", ["--query", "--hash", storePath], options);
  if (queried.code !== 0) return refuse(exited(`nix-store --query --hash ${storePath}`, queried));
  const hash = queried.stdout.trim();
  const turned = await system.run("nix-hash", ["--type", "sha256", "--to-base16", hash], options);
  if (turned.code !== 0) return refuse(exited(`nix-hash --to-base16 of ${storePath}`, turned));
  const got = turned.stdout.trim();
  if (got !== archive.sha256) {
    return refuse(
      `${differs(`the NAR of ${storePath}, ${name} ${version},`, got, archive)}, so nothing of it runs`,
    );
  }
  return accept({ ...setup, path: before([join(storePath, "bin")], setup) });
}

/** Gives the job the chain: PROTO_HOME by $GITHUB_ENV, and its folders by $GITHUB_PATH. */
async function giveJob(system: System, setup: SetupEnvironment): Promise<Checked<undefined>> {
  // The runner puts each line of $GITHUB_PATH before the ones written
  // earlier, so the first folder of PATH goes last.
  const lines: string[] = [];
  for (const folder of [...setup.path].reverse()) {
    const line = pathCommand(folder);
    if (!line.ok) return line;
    lines.push(line.value);
  }
  const runner = system.environment();
  if (setup.protoHome !== undefined) {
    await system.appendFile(runner.GITHUB_ENV ?? "", fileCommand("PROTO_HOME", setup.protoHome));
  }
  if (lines.length > 0) await system.appendFile(runner.GITHUB_PATH ?? "", lines.join(""));
  return accept(undefined);
}

/**
 * Installs the setups of the answer in their order, `env` the variables
 * their programs run with, and answers what they give `sluice job run`:
 * nothing where the pool names none. It writes to the runner's files only
 * once every setup is checked.
 */
export async function installSetups(
  system: System,
  setups: readonly NamedSetup[],
  machine: Machine,
  folder: RunFolder,
  env: Variables,
): Promise<Checked<SetupEnvironment>> {
  if (setups.length === 0) {
    system.print(
      "sluice job setup names no setup, so sluice-action installs none, and the checks run in the job's own environment",
    );
    return accept(noSetup);
  }
  const plan = planSetups(setups, machine);
  if (!plan.ok) return plan;
  if (plan.value.some((setup) => setup.installs.some((each) => each.how === "nix"))) {
    const none = await checkNoNix(system, env);
    if (!none.ok) return none;
  }
  let given = noSetup;
  for (const { name, installs } of plan.value) {
    for (const each of installs) {
      const installed =
        each.how === "proto"
          ? await installProto(system, each, folder.proto, env, given)
          : each.how === "nix"
            ? await installNix(system, each, folder, env, given)
            : await installStorePath(system, each, folder, env, given);
      if (!installed.ok) return installed;
      given = installed.value;
    }
    // A proto that an earlier setup gives keeps its tools in the run's home too.
    if (name === "proto") given = withProto(folder.proto, given);
  }
  const reached = await giveJob(system, given);
  return reached.ok ? accept(given) : reached;
}
