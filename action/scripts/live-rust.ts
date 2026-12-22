// The live check of the answered proto's Rust: `node scripts/live-rust.ts`,
// the task action:live-rust, in the live tier, check-live, which reads the
// network, is run by hand, and is required by no gate. It asks the pinned
// sluice for the setup proto (live-answer.ts), installs this host's archive
// as the checks action installs it, by the answer's SHA-256, and runs
// `proto install --config-mode upwards` as sluice's equipping runs it. This
// happens in a tree that pins rust 1.99.1 and whose rust-toolchain.toml
// lists only the components clippy and rustfmt, in a HOME, PROTO_HOME,
// RUSTUP_HOME and CARGO_HOME of its own, with no Rust of the host on PATH.
// It passes only where the toolchain's folder holds rustc and cargo, and
// `rustc --version` and `cargo --version` then run in that tree and name
// 1.99.1 (pool-setup). It imports nothing from node_modules, and it
// removes all that it wrote.

import { mkdir, mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { layout } from "../src/folder.ts";
import { installSetups } from "../src/setup.ts";
import { exists, fail, hostMachine, LiveSystem, must, passed, runCheck } from "./live.ts";
import { liveAnswer } from "./live-answer.ts";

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

function say(words: string): void {
  console.log(`live-rust: ${words}`);
}

async function check(): Promise<void> {
  const machine = hostMachine();

  for (const folder of hostFolders) {
    for (const program of rustPrograms) {
      if (await exists(join(folder, program))) {
        fail(`${join(folder, program)} is the host's ${program}, on the PATH the check keeps`);
      }
    }
  }

  const root = await mkdtemp(join(tmpdir(), "sluice-action-live-rust-"));
  try {
    const home = join(root, "home");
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

    const hostPath = hostFolders.join(":");
    const live = new LiveSystem(root, { PATH: hostPath });
    const { setup } = await liveAnswer(live, machine, ["proto"], join(root, "answer"));
    const version = setup[0]?.installs[0]?.version;
    const given = must(await installSetups(live, setup, machine, layout(root), live.environment()));
    const protoHome = given.protoHome ?? fail("the answer's setup proto gives no PROTO_HOME");

    const env: Record<string, string> = {
      HOME: home,
      TMPDIR: temporary,
      PROTO_HOME: protoHome,
      RUSTUP_HOME: rustupHome,
      CARGO_HOME: cargoHome,
      PATH: [...given.path, join(cargoHome, "bin"), hostPath].join(":"),
    };
    say(`proto install --config-mode upwards, in a tree that pins rust ${rust}`);
    passed(
      "proto install --config-mode upwards",
      await live.run("proto", ["install", "--config-mode", "upwards"], {
        env,
        cwd: tree,
        stream: true,
      }),
    );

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
      const ran = passed(
        `${program} --version`,
        await live.run(program, ["--version"], { env, cwd: tree }),
      );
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

await runCheck("live-rust", check);
