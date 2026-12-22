// The live check of devenv on Linux: `node scripts/live-devenv.ts`, the
// task action:live-devenv, in the live tier, check-live, which reads the
// network, is run by hand, and is required by no gate. It asks the pinned
// sluice for the setup ["devenv", "proto"] (live-answer.ts), installs it
// as the checks action does, and enters a tree whose devenv.nix gives
// hello by the answer's entering command, as `sluice job run` does. It
// passes only where hello runs in the environment which that prints, and
// where the post step's removal then leaves no run folder and no /nix
// (pool-setup; checkout-release). On a Linux host that holds no /nix it
// runs there. Elsewhere it runs itself in a container for each of the two
// systems at once, of the Node that .prototools pins, with this tree
// mounted read-only and a user that has sudo, as GitHub's runner has. It
// imports nothing from node_modules, and removes all that it wrote, its
// containers and the images it pulled too.

import { randomUUID } from "node:crypto";
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { removeNix } from "../src/checks-post.ts";
import { layout } from "../src/folder.ts";
import { NodeSystem } from "../src/node-system.ts";
import { installSetups, nixFolder } from "../src/setup.ts";
import { programVariables } from "../src/variables.ts";
import { exists, fail, hostMachine, LiveSystem, must, passed, runCheck } from "./live.ts";
import { liveAnswer } from "./live-answer.ts";

const name = "live-devenv";
const root = join(import.meta.dirname, "..", "..");

/**
 * The systems of GitHub's Linux runners, as a container engine names them,
 * each with Docker's repository of its own Node images. A tag of `node`
 * itself is one system's at a time, and would move under the other check
 * and under the person's own images.
 */
const platforms = [
  { arch: "arm64", repository: "arm64v8/node" },
  { arch: "amd64", repository: "amd64/node" },
] as const;

/** The tree's devenv.nix. Its inputs are this repository's own, by its devenv.yaml and devenv.lock. */
const devenvNix = "{ pkgs, ... }: { packages = [ pkgs.hello ]; }\n";

function say(words: string): void {
  console.log(`${name}: ${words}`);
}

/** The check on this Linux host. */
async function checkHere(): Promise<void> {
  const machine = hostMachine();
  const on = `${machine.system} on ${machine.arch}`;
  const folder = await mkdtemp(join(tmpdir(), "sluice-action-live-devenv-"));
  const home = join(folder, "home");
  const tree = join(folder, "tree");
  const run = layout(join(folder, "run"));
  const live = new LiveSystem(folder, { HOME: home, PATH: "/usr/bin:/bin" });
  let removed: readonly string[] = [];
  try {
    for (const each of [home, tree, run.root]) await mkdir(each);
    const chain = ["devenv", "proto"];
    const answered = await liveAnswer(live, machine, chain, join(folder, "answer"));
    const variables = live.environment();
    const given = must(await installSetups(live, answered.setup, machine, run, variables));
    say(`${on}: installed ${chain.join(" and then ")}`);

    await writeFile(join(tree, "devenv.nix"), devenvNix);
    for (const file of ["devenv.yaml", "devenv.lock"]) {
      await copyFile(join(root, file), join(tree, file));
    }
    const [program, ...args] = answered.entering.devenv ?? [];
    if (program === undefined) fail("the answer's setup devenv has no entering command");
    const command = [program, ...args].join(" ");
    const env = programVariables(variables, given);
    const entered = passed(command, await live.run(program, args, { env, cwd: tree }));
    const printed = join(folder, "entered.sh");
    await writeFile(printed, entered.stdout);
    const hello = passed(
      "hello, in the environment that devenv.nix gives",
      await live.run("bash", ["-c", 'source "$1" >&2 && command -v hello && hello', "-", printed], {
        env,
        cwd: tree,
      }),
    );
    const [path, words] = hello.stdout.trim().split("\n");
    if (!path?.startsWith("/nix/store/")) {
      fail(`hello is ${path}, not the one that devenv.nix gives`);
    }
    say(`${on}: ${command} exited 0, and hello says ${JSON.stringify(words)}`);
  } finally {
    // As the post step removes a run, whatever came before.
    await live.removeFolder(run.root);
    if (await exists(nixFolder)) removed = await removeNix(live);
    await rm(folder, { recursive: true, force: true });
  }
  if (removed.length > 0) fail(removed.join("; "));
  for (const each of [folder, nixFolder]) {
    if (await exists(each)) fail(`${on}: ${each} is still there once the install is removed`);
  }
  say(`${on}: the install is removed, and ${nixFolder} no longer exists`);
}

/**
 * The container's own steps: a user with sudo, then this check as that
 * user. Where the engine emulates the container's system, its kernel loads
 * no seccomp filter of that system, without which Nix builds nothing, so
 * there Nix is told to load none.
 */
const inContainer = (emulated: boolean) => `set -e
${emulated ? "mkdir -p /etc/nix && echo 'filter-syscalls = false' > /etc/nix/nix.conf" : ":"}
apt-get update -qq
apt-get install -y -qq sudo >/dev/null 2>&1
echo 'node ALL=(ALL) NOPASSWD:ALL' > /etc/sudoers.d/node
exec sudo -u node /usr/local/bin/node /tree/action/scripts/live-devenv.ts`;

/** The check in a container of each system, at once. */
async function checkInContainers(): Promise<void> {
  const system = new NodeSystem();
  const env = system.environment();
  const node = /^node = "([0-9.]+)"$/m.exec(await readFile(join(root, ".prototools"), "utf8"))?.[1];
  if (node === undefined) fail(".prototools pins no node");
  const asked = await system.run("docker", ["version", "--format", "{{.Server.Arch}}"], { env });
  const engine = passed("docker version, of the container engine", asked).stdout.trim();
  const checks = platforms.map(async ({ arch, repository }) => {
    const image = `${repository}:${node}`;
    const held = await system.run("docker", ["image", "inspect", image], { env });
    const container = `sluice-action-${name}-${randomUUID()}`;
    try {
      const ran = await system.run(
        "docker",
        [
          "run",
          "--rm",
          "--init",
          "--name",
          container,
          "--platform",
          `linux/${arch}`,
          "--volume",
          `${root}:/tree:ro`,
          image,
          "sh",
          "-c",
          inContainer(arch !== engine),
        ],
        { env, stream: true },
      );
      return ran.code === 0 ? [] : [`the check in ${image} exited ${ran.code}`];
    } finally {
      await system.run("docker", ["rm", "--force", container], { env });
      // An image that the host held before the check stays.
      if (held.code !== 0) await system.run("docker", ["rmi", image], { env });
    }
  });
  const failures = (await Promise.all(checks)).flat();
  if (failures.length > 0) fail(failures.join("; "));
}

const here = process.platform === "linux" && !(await exists(nixFolder));
await runCheck(name, here ? checkHere : checkInContainers);
