// The live check of the pinned proto's Rust: `node scripts/live-rust.ts`,
// the task action:live-rust, in the live tier, check-live, which reads the
// network, is run by hand, and is required by no gate. It downloads each
// archive that action/setups.json pins and checks each one's SHA-256
// against the pin. Then it installs the archive for this host as the
// checks action installs it, and runs `proto install --config-mode
// upwards` as sluice's equipping runs it. This happens in a tree that pins
// rust 1.99.1 and whose rust-toolchain.toml lists only the components
// clippy and rustfmt, in a HOME, PROTO_HOME, RUSTUP_HOME and CARGO_HOME of
// its own, with no Rust of the host on PATH. It passes only where the
// toolchain's folder holds rustc and cargo, and `rustc --version` and
// `cargo --version` then run in that tree and name 1.99.1 (pool-setup).
// It imports nothing from node_modules, and it removes all that it wrote.

import { access, mkdir, mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Checked } from "../src/checked.ts";
import { download } from "../src/download.ts";
import { sha256 } from "../src/install.ts";
import { machineFor } from "../src/machine.ts";
import { NodeSystem } from "../src/node-system.ts";
import { installProto, protoUrl } from "../src/setup.ts";
import { protoArchives, readSetups, setupsFile } from "../src/setups.ts";
import type { Ran } from "../src/system.ts";
import { protoPath } from "../src/variables.ts";

/** The Rust that the tree pins: timber's, whose pool runs found no rustc and no cargo. */
const rust = "1.99.1";

/** The tree's .prototools. */
const prototools = `rust = "${rust}"\n`;

/** The tree's rust-toolchain.toml, which lists only clippy and rustfmt, as timber's does. */
const toolchain = `[toolchain]
channel = "${rust}"
components = ["clippy", "rustfmt"]
profile = "minimal"
`;

/** The host's folders on PATH: the system's own, which hold no Rust. */
const hostFolders = ["/usr/bin", "/bin"];
const rustPrograms = ["rustc", "cargo", "rustup"];

/** RUNNER_OS and RUNNER_ARCH, as a runner on this host would name them. */
const runnerOs: Record<string, string> = { linux: "Linux", darwin: "macOS" };
const runnerArch: Record<string, string> = { x64: "X64", arm64: "ARM64" };

/** A finding that fails the check, once the check has removed what it wrote. */
class Finding extends Error {}

function must<T>(checked: Checked<T>): T {
  if (checked.ok) return checked.value;
  fail(checked.words);
}

function fail(words: string): never {
  throw new Finding(words);
}

function say(words: string): void {
  console.log(`live-rust: ${words}`);
}

async function exists(path: string): Promise<boolean> {
  try {
    await access(path);
    return true;
  } catch {
    return false;
  }
}

function ranWords(what: string, ran: Ran): string {
  return `${what} exited ${ran.code}: ${(ran.stderr || ran.stdout).trim()}`;
}

/** The checks action's System, writing the runner's files into the check's own folder. */
class LiveSystem extends NodeSystem {
  readonly runner: Readonly<Record<string, string>>;
  constructor(runner: Readonly<Record<string, string>>) {
    super();
    this.runner = runner;
  }
  override environment(): Readonly<Record<string, string>> {
    return this.runner;
  }
}

async function check(): Promise<void> {
  const pins = must(readSetups(await new NodeSystem().readText(setupsFile)));
  const { version } = pins.proto;
  const machine = must(
    machineFor(
      runnerOs[process.platform] ?? process.platform,
      runnerArch[process.arch] ?? process.arch,
    ),
  );

  for (const folder of hostFolders) {
    for (const program of rustPrograms) {
      if (await exists(join(folder, program))) {
        fail(`${join(folder, program)} is the host's ${program}, on the PATH the check keeps`);
      }
    }
  }

  // Each pinned archive is the bytes the release serves.
  const system = new NodeSystem();
  for (const archive of protoArchives) {
    const fetched = must(await download(system, protoUrl(version, archive)));
    const got = sha256(fetched);
    if (got !== pins.proto.assets[archive]) {
      fail(
        `${archive} of proto ${version} has the SHA-256 ${got} as downloaded, and action/setups.json names ${pins.proto.assets[archive]}`,
      );
    }
    say(`${archive} of proto ${version} has the SHA-256 that action/setups.json names, ${got}`);
  }

  const root = await mkdtemp(join(tmpdir(), "sluice-action-live-rust-"));
  try {
    const home = join(root, "home");
    const protoHome = join(root, "proto");
    // rustup's homes are its defaults under HOME, as on GitHub's runner,
    // which sets neither. proto's Rust plugin before 0.14.1 made its
    // toolchain's folder under $HOME/.rustup whatever RUSTUP_HOME named, so
    // with rustup's homes outside HOME, proto 0.63.1 passed this check.
    const rustupHome = join(home, ".rustup");
    const cargoHome = join(home, ".cargo");
    const temporary = join(root, "tmp");
    const tree = join(root, "tree");
    for (const folder of [home, temporary, tree]) {
      await mkdir(folder, { recursive: true });
    }
    await writeFile(join(tree, ".prototools"), prototools);
    await writeFile(join(tree, "rust-toolchain.toml"), toolchain);

    const runnerFiles = {
      GITHUB_ENV: join(root, "github-env"),
      GITHUB_PATH: join(root, "github-path"),
    };
    const live = new LiveSystem(runnerFiles);
    const hostPath = hostFolders.join(":");
    must(await installProto(live, pins, machine, protoHome, { PATH: hostPath }));

    const env: Record<string, string> = {
      HOME: home,
      TMPDIR: temporary,
      PROTO_HOME: protoHome,
      RUSTUP_HOME: rustupHome,
      CARGO_HOME: cargoHome,
      PATH: [...protoPath(protoHome), join(cargoHome, "bin"), hostPath].join(":"),
    };
    say(`proto install --config-mode upwards, in a tree that pins rust ${rust}`);
    const installed = await live.run("proto", ["install", "--config-mode", "upwards"], {
      env,
      cwd: tree,
      stream: true,
    });
    if (installed.code !== 0) fail(ranWords("proto install --config-mode upwards", installed));

    const toolchains = join(rustupHome, "toolchains");
    const named = (await readdir(toolchains).catch(() => [])).filter((each) =>
      each.startsWith(`${rust}-`),
    );
    if (named.length !== 1) {
      fail(`${toolchains} holds ${JSON.stringify(named)}, not one toolchain ${rust}-<host>`);
    }
    const folder = join(toolchains, named[0] ?? "");
    for (const program of ["rustc", "cargo"]) {
      if (!(await exists(join(folder, "bin", program)))) {
        fail(`proto ${version} installed the toolchain ${named[0]} with no ${program}`);
      }
    }

    const answers: string[] = [];
    for (const program of ["rustc", "cargo"]) {
      const ran = await live.run(program, ["--version"], { env, cwd: tree });
      if (ran.code !== 0) fail(ranWords(`${program} --version`, ran));
      const answer = ran.stdout.trim();
      if (!answer.startsWith(`${program} ${rust} `)) {
        fail(`${program} --version answered ${JSON.stringify(answer)}, not ${program} ${rust}`);
      }
      answers.push(answer);
    }
    say(
      `proto ${version} installed the toolchain ${named[0]}, from a rust-toolchain.toml that lists only clippy and rustfmt: ${answers.join("; ")}`,
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}

try {
  await check();
} catch (error) {
  if (!(error instanceof Finding)) throw error;
  console.error(`live-rust: ${error.message}`);
  process.exitCode = 1;
}
