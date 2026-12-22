// The setup that the pinned sluice answers for a chain, which the live
// checks install as a run does (pool-setup). It installs the sluice of
// action/release.json for this host as the actions do, and runs `sluice
// job setup --branch main --json` in a scratch repository whose policy
// names one pool on GitHub with the chain, a bare clone its origin, in a
// HOME of its own. So no release, address or digest of a setup is written
// in this tree. Everything it writes is in the folder it is given.

import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { installSluice } from "../src/install.ts";
import type { Machine } from "../src/machine.ts";
import { readRelease, releaseFile } from "../src/release.ts";
import { type NamedSetup, readSetupAnswer, setupArgs } from "../src/sluice.ts";
import type { System } from "../src/system.ts";
import { must, passed } from "./live.ts";

/** The scratch repository's policy: one pool on GitHub that names the chain. */
function policy(chain: readonly string[]): string {
  return `[tests]
runner = "moon"

[systems]
linux-x64 = { os = "linux", arch = "x86_64" }

[signers.github]
github = "live/check/.github/workflows/sluice.yml"
systems = ["linux-x64"]

[pools.github]
github = { workflow = ".github/workflows/sluice.yml" }
signer = "github"
runners = { linux-x64 = "ubuntu-24.04" }
setup = ${JSON.stringify(chain)}
`;
}

export interface LiveAnswer {
  /** The chain, as the checks action reads it. */
  readonly setup: readonly NamedSetup[];
  /** Each setup's entering command by its name, which `sluice job run` runs and the action ignores. */
  readonly entering: Readonly<Record<string, readonly string[] | null>>;
}

/** Asks the pinned sluice for the setup of a pool that names `chain`, writing in `folder` alone. */
export async function liveAnswer(
  system: System,
  machine: Machine,
  chain: readonly string[],
  folder: string,
): Promise<LiveAnswer> {
  const home = join(folder, "home");
  const repository = join(folder, "repository");
  const origin = join(folder, "origin.git");
  await mkdir(home, { recursive: true });
  await mkdir(join(repository, ".config"), { recursive: true });
  await writeFile(join(repository, ".config", "sluice.toml"), policy(chain));

  const env = {
    HOME: home,
    PATH: "/usr/bin:/bin",
    GIT_AUTHOR_NAME: "live check",
    GIT_AUTHOR_EMAIL: "live@check.invalid",
    GIT_COMMITTER_NAME: "live check",
    GIT_COMMITTER_EMAIL: "live@check.invalid",
  };
  const release = must(readRelease(await system.readText(releaseFile)));
  const sluice = must(await installSluice(system, release, machine, folder, env));
  for (const args of [
    ["init", "--quiet", "--initial-branch=main"],
    ["add", "."],
    ["commit", "--quiet", "--message=the policy"],
    ["clone", "--quiet", "--bare", ".", origin],
    ["remote", "add", "origin", origin],
  ]) {
    passed(`git ${args[0]}`, await system.run("git", args, { env, cwd: repository }));
  }

  const command = setupArgs({ kind: "head", head: "", branch: "main", system: "" });
  const ran = await system.run(sluice, command, { env, cwd: repository });
  const { setup } = must(readSetupAnswer(ran));
  const raw = JSON.parse(ran.stdout) as {
    setup: { name: string; entering: string[] | null }[];
  };
  return {
    setup,
    entering: Object.fromEntries(raw.setup.map((each) => [each.name, each.entering])),
  };
}
