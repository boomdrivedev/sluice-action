// The setup that the claimed run's pool names for its machines, as `sluice
// job setup` reads it from the branch's policy
// (a-pool-names-the-setup-of-its-machines). The action knows proto alone,
// and refuses any other setup, nix and devenv among them, before it
// downloads one (pool-setup). A pool that names no setup gets proto too,
// for now (unnamedSetup). proto is the release that action/setups.json
// pins, its archive for the runner's machine extracted only once its
// SHA-256 equals the pin's, into a proto home of the run's own. Only then
// does the setup reach the job: PROTO_HOME by $GITHUB_ENV and proto's
// folders by $GITHUB_PATH, for `sluice job run` and every later step. The
// action runs no proto command and changes no shell profile: sluice's
// equipping of the checkout installs its .prototools pins.

import { join } from "node:path";
import { accept, type Checked, refuse } from "./checked.ts";
import { download } from "./download.ts";
import { exited, sha256 } from "./install.ts";
import type { Machine } from "./machine.ts";
import type { SetupPins } from "./setups.ts";
import type { System } from "./system.ts";
import { protoPath } from "./variables.ts";
import { fileCommand, pathCommand } from "./workflow.ts";

/** The setups the action installs. */
export const knownSetups = ["proto"] as const;
export type Setup = (typeof knownSetups)[number];

function isKnown(name: string): name is Setup {
  return (knownSetups as readonly string[]).includes(name);
}

/** Checks each name of the pool's setup, refusing every name the action does not know, naming them and what it knows. */
export function checkSetups(names: readonly string[]): Checked<readonly Setup[]> {
  const unknown = names.filter((name) => !isKnown(name));
  if (unknown.length > 0) {
    const which = unknown.length === 1 ? "setup" : "setups";
    return refuse(
      `sluice job setup names the ${which} ${unknown.map((name) => JSON.stringify(name)).join(", ")}, which sluice-action does not know: it knows ${knownSetups.join(", ")}`,
    );
  }
  return accept(names.filter(isKnown));
}

/**
 * The setup the action installs where the pool names none: proto. This
 * departs from a-pool-names-the-setup-of-its-machines@0f8ba9b0548e, point
 * 4, where such a pool takes the job's own environment, and from
 * a-tool-runs-in-a-workflow-only-as-one-step-of-its-own-action@f003ba29d660,
 * where the action installs no setup the policy does not name. deneb's sluice
 * 0.133.0, which reads .config/sluice.toml on every landing, refuses a
 * `setup` key under `[pools.<name>]`, so sluice's and timber's mains
 * cannot name the proto their pools need; the person chose this on
 * 2026-12-17. The commit that takes sluice's next release into
 * action/release.json removes it, with the stuck release's cleanup
 * (a-tools-workflows-run-its-release-or-a-stuck-releases-fix-build@dead0e25f435,
 * point 7).
 */
export const unnamedSetup: readonly Setup[] = ["proto"];

/** The address of a proto release's archive. */
export function protoUrl(version: string, archive: string): string {
  return `https://github.com/moonrepo/proto/releases/download/v${version}/${archive}`;
}

/**
 * Installs the pinned proto into the run's proto home: downloads its
 * archive for the runner's machine, checks its SHA-256 against the pin's,
 * and extracts `proto` and `proto-shim` into its bin/ with the runner's
 * tar, run with `env`. Then, and only then, it writes PROTO_HOME to
 * $GITHUB_ENV and proto's folders to $GITHUB_PATH.
 */
export async function installProto(
  system: System,
  pins: SetupPins,
  machine: Machine,
  home: string,
  env: Readonly<Record<string, string>>,
): Promise<Checked<string>> {
  const { version } = pins.proto;
  const archive = machine.proto;
  const pinned = pins.proto.assets[archive];
  const url = protoUrl(version, archive);
  system.print(`sluice-action installs proto ${version} from ${url}`);
  const fetched = await download(system, url);
  if (!fetched.ok) return fetched;
  const got = sha256(fetched.value);
  if (got !== pinned) {
    return refuse(
      `${archive} of proto ${version} has the SHA-256 ${got} as downloaded, and action/setups.json names ${pinned}, so no proto is extracted`,
    );
  }
  const bin = join(home, "bin");
  const path = join(home, archive);
  await system.makeFolder(bin, 0o700);
  await system.writeFile(path, fetched.value, 0o600);
  const inner = archive.replace(/\.tar\.xz$/, "");
  const tar = await system.run(
    "tar",
    ["-xJf", path, "-C", bin, "--strip-components=1", `${inner}/proto`, `${inner}/proto-shim`],
    { env },
  );
  if (tar.code !== 0) return refuse(exited(`tar's extraction of ${archive}`, tar));

  const runner = system.environment();
  // The runner puts each line of $GITHUB_PATH before the ones written
  // earlier, so bin/ goes first for shims/ to stand before it.
  const lines: string[] = [];
  for (const folder of protoPath(home).reverse()) {
    const line = pathCommand(folder);
    if (!line.ok) return line;
    lines.push(line.value);
  }
  await system.appendFile(runner.GITHUB_ENV ?? "", fileCommand("PROTO_HOME", home));
  await system.appendFile(runner.GITHUB_PATH ?? "", lines.join(""));
  return accept(home);
}

/**
 * Installs each setup the pool names, in their order, refusing any the
 * action does not know before any download, and, where the pool names
 * none, the unnamed setup, saying so. Answers proto's home where proto is
 * installed.
 */
export async function installSetups(
  system: System,
  names: readonly string[],
  pins: SetupPins,
  machine: Machine,
  home: string,
  env: Readonly<Record<string, string>>,
): Promise<Checked<string | undefined>> {
  const checked = checkSetups(names);
  if (!checked.ok) return checked;
  let setups = checked.value;
  if (setups.length === 0) {
    system.print(
      `sluice job setup names no setup, so sluice-action installs ${unnamedSetup.join(", ")}`,
    );
    setups = unnamedSetup;
  }
  let proto: string | undefined;
  for (const setup of setups) {
    if (setup === "proto") {
      const installed = await installProto(system, pins, machine, home, env);
      if (!installed.ok) return installed;
      proto = installed.value;
    }
  }
  return accept(proto);
}
