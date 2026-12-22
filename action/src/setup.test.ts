import assert from "node:assert/strict";
import { test } from "node:test";
import { layout } from "./folder.ts";
import { sha256 } from "./install.ts";
import { machineFor } from "./machine.ts";
import {
  answer,
  cacheKey,
  devenvDigest,
  devenvHash,
  nixArchive,
  nixUrl,
  protoArchive,
  protoUrl,
  runners,
  serveSetups,
  setups,
} from "./setup.fake.ts";
import { installSetups } from "./setup.ts";
import { readSetupAnswer } from "./sluice.ts";
import { FakeSystem } from "./system.fake.ts";

const run = "/t/run";
const [x64, arm64, macos] = runners;
const linux = [x64, arm64];
const nixBin = `${run}/nix/home/.nix-profile/bin`;
const protoFolders = [`${run}/proto/shims`, `${run}/proto/bin`];
const env = { PATH: "/usr/bin:/bin", HOME: "/home/runner" };
const replaced = new TextEncoder().encode("another archive");

/** A runner whose run folder is /t/run, with its runner files, each archive and the programs of an install. */
function runner(): FakeSystem {
  const system = new FakeSystem({
    ...env,
    GITHUB_ENV: "/r/env",
    GITHUB_PATH: "/r/path",
    GITHUB_STATE: "/r/state",
  });
  system.placeFolder(run, 0o700);
  system.placeFolder("/r");
  serveSetups(system, run);
  return system;
}

/** Installs a chain, as the answer names it, on a runner's machine. */
async function install(
  system: FakeSystem,
  on: { readonly os: string; readonly arch: string },
  chain: readonly unknown[],
  variables: Readonly<Record<string, string>> = env,
) {
  const machine = machineFor(on.os, on.arch);
  assert.ok(machine.ok);
  const read = readSetupAnswer(answer(...chain));
  assert.ok(read.ok, read.ok ? "" : read.words);
  return installSetups(system, read.value.setup, machine.value, layout(run), variables);
}

const requested = (system: FakeSystem) => system.actsOf("request").map((each) => each.url);
const ran = (system: FakeSystem) => system.actsOf("run").map((each) => each.program);

/** The runner's files hold nothing: the job is as it was before the step. */
function jobUnchanged(system: FakeSystem): void {
  assert.equal(system.text("/r/env"), undefined);
  assert.equal(system.text("/r/path"), undefined);
}

function refusal(got: Awaited<ReturnType<typeof install>>): string {
  assert.equal(got.ok, false);
  return got.ok ? "" : got.words;
}

// What cannot be installed is refused first.

test("an archive of a setup other than proto or nix is refused, naming it and the runner, before any download", async () => {
  const system = runner();
  assert.equal(
    refusal(await install(system, x64, [setups.proto, setups.mise])),
    "the setup mise installs mise 2026.12.1 from an archive, and sluice-action installs the archives of proto and nix alone: this runner is Linux on X64",
  );
  assert.deepEqual(system.acts, []);
});

test("a release with no archive for the runner's system is refused, naming both, before any download", async () => {
  const system = runner();
  const [release] = setups.proto.installs;
  const archives = release?.archives.filter((each) => each.arch === "x86_64");
  const setup = { ...setups.proto, installs: [{ ...release, archives }] };
  assert.equal(
    refusal(await install(system, arm64, [setup])),
    "the setup proto installs proto 0.64.2, and sluice job setup names no archive of it for this system: this runner is Linux on ARM64",
  );
  assert.deepEqual(system.acts, []);
});

test("nix and devenv on macOS are refused, naming nix and macOS, before any download", async () => {
  for (const setup of [setups.nix, setups.devenv]) {
    const system = runner();
    assert.equal(
      refusal(await install(system, macos, [setups.proto, setup])),
      `the setup ${setup.name} installs nix 2.36.0, which sluice-action installs on Linux alone: this runner is macOS on ARM64`,
    );
    assert.deepEqual(system.acts, []);
  }
});

test("a store path on macOS, and one with no Nix before it, are refused before any download", async () => {
  const alone = { ...setups.devenv, installs: setups.devenv.installs.slice(1) };
  const mac = runner();
  assert.match(
    refusal(await install(mac, macos, [alone])),
    /^the setup devenv installs devenv 2\.4\.0, which sluice-action installs on Linux alone/,
  );
  assert.deepEqual(mac.acts, []);
  const system = runner();
  assert.match(
    refusal(await install(system, x64, [alone])),
    /^the setup devenv installs devenv 2\.4\.0 from the Nix store, and no setup installs nix first/,
  );
  assert.deepEqual(system.acts, []);
});

test("a chain that installs Nix where /nix exists is refused naming /nix, before any download, and saves no state", async () => {
  const system = runner();
  system.placeFolder("/nix");
  assert.match(
    refusal(await install(system, x64, [setups.proto, setups.nix])),
    /this runner already holds \/nix, which sluice-action neither uses nor removes$/,
  );
  assert.deepEqual(ran(system), ["test"]);
  assert.deepEqual(requested(system), []);
  assert.equal(system.text("/r/state"), undefined);
  assert.equal(system.modeOf("/nix"), 0o755);
});

test("a chain that installs no Nix takes a runner that holds /nix as it is", async () => {
  const system = runner();
  system.placeFolder("/nix");
  assert.ok((await install(system, x64, [setups.proto])).ok);
  assert.deepEqual(ran(system), ["tar"]);
});

// proto.

test("on each machine, proto is the answer's archive for it, extracted into the run's proto home", async () => {
  for (const each of runners) {
    const system = runner();
    assert.deepEqual(await install(system, each, [setups.proto]), {
      ok: true,
      value: { path: protoFolders, protoHome: `${run}/proto` },
    });
    assert.deepEqual(requested(system), [protoUrl(each.proto)]);
    assert.deepEqual(system.actsOf("run"), [
      {
        kind: "run",
        program: "tar",
        args: [
          "-xJf",
          `${run}/proto/${each.proto}.tar.xz`,
          "-C",
          `${run}/proto/bin`,
          "--strip-components=1",
          `${each.proto}/proto`,
          `${each.proto}/proto-shim`,
        ],
        env,
        cwd: undefined,
      },
    ]);
    assert.match(system.text("/r/env") ?? "", /^PROTO_HOME<<(.+)\n\/t\/run\/proto\n\1\n$/);
    assert.equal(system.text("/r/path"), `${run}/proto/bin\n${run}/proto/shims\n`);
  }
});

test("a proto archive whose digest differs is refused naming it and both digests, and nothing is extracted", async () => {
  const system = runner();
  system.serve("GET", protoUrl(x64.proto), { status: 200, bytes: replaced });
  assert.equal(
    refusal(await install(system, x64, [setups.proto])),
    `${x64.proto}.tar.xz of proto 0.64.2, as downloaded, has the SHA-256 ${sha256(replaced)}, and sluice job setup names ${sha256(protoArchive)}, so nothing of it is extracted`,
  );
  assert.deepEqual(system.actsOf("write"), []);
  assert.deepEqual(ran(system), []);
  jobUnchanged(system);
});

test("a proto download that answers 404 is refused naming the address and 404", async () => {
  const system = runner();
  system.routes.clear();
  assert.equal(
    refusal(await install(system, arm64, [setups.proto])),
    `the download of ${protoUrl(arm64.proto)} failed: 404 Not Found`,
  );
  jobUnchanged(system);
});

test("no proto command runs", async () => {
  const system = runner();
  await install(system, x64, [setups.proto]);
  assert.deepEqual(ran(system), ["tar"]);
});

// Nix.

test("on Linux on X64 and on ARM64, Nix is installed by its release's installer, in a HOME of the run's", async () => {
  for (const each of linux) {
    const system = runner();
    const variables = {
      ...env,
      NIX_CONFIG: "require-sigs = false",
      NIX_REMOTE: "daemon",
      XDG_CONFIG_HOME: "/home/runner/.config",
    };
    assert.deepEqual(await install(system, each, [setups.nix], variables), {
      ok: true,
      value: { path: [nixBin] },
    });
    assert.deepEqual(requested(system), [nixUrl(each.nix)]);
    const [there, tar, installer, ...rest] = system.actsOf("run");
    assert.deepEqual(rest, []);
    assert.deepEqual([there?.program, there?.args], ["test", ["-e", "/nix"]]);
    assert.deepEqual(
      [tar?.program, tar?.args],
      [
        "tar",
        [
          "-xJf",
          `${run}/nix/${each.nix}.tar.xz`,
          "-C",
          `${run}/nix/release`,
          "--strip-components=1",
        ],
      ],
    );
    assert.deepEqual(installer, {
      kind: "run",
      program: `${run}/nix/release/install`,
      args: ["--no-daemon", "--no-channel-add", "--no-modify-profile"],
      env: { PATH: "/usr/bin:/bin", HOME: `${run}/nix/home` },
      cwd: undefined,
    });
    assert.equal(system.text("/r/env"), undefined);
    assert.equal(system.text("/r/path"), `${nixBin}\n`);
  }
});

test("a Nix archive whose digest differs is refused naming it and both digests, with nothing extracted or run", async () => {
  const system = runner();
  system.serve("GET", nixUrl(x64.nix), { status: 200, bytes: replaced });
  assert.equal(
    refusal(await install(system, x64, [setups.nix])),
    `${x64.nix}.tar.xz of nix 2.36.0, as downloaded, has the SHA-256 ${sha256(replaced)}, and sluice job setup names ${sha256(nixArchive)}, so nothing of it is extracted`,
  );
  assert.deepEqual(ran(system), ["test"]);
  assert.equal(system.text("/r/state"), undefined);
  jobUnchanged(system);
});

test("an installer that fails is refused naming its words, and the state says that /nix is the run's", async () => {
  const system = runner();
  let state: string | undefined;
  system.programs.set(`${run}/nix/release/install`, (_args, _options, fake) => {
    state = fake.text("/r/state");
    return { code: 1, stdout: "", stderr: "please run 'mkdir -m 0755 /nix' as root\n" };
  });
  assert.equal(
    refusal(await install(system, x64, [setups.nix])),
    "the installer of nix 2.36.0 exited 1: please run 'mkdir -m 0755 /nix' as root",
  );
  // Saved before the installer started, for a /nix that it left half made.
  assert.match(state ?? "", /^nix<<(.+)\ntrue\n\1\n$/);
  jobUnchanged(system);
});

// A store path.

test("on Linux on X64 and on ARM64, devenv is its store path, taken from cache.nixos.org by that cache's key", async () => {
  for (const each of linux) {
    const system = runner();
    const got = await install(system, each, [setups.devenv], {
      ...env,
      NIX_CONFIG: "require-sigs = false",
      NIX_PATH: "nixpkgs=/n",
    });
    assert.deepEqual(got, { ok: true, value: { path: [`${each.devenv}/bin`, nixBin] } });
    const nix = system.actsOf("run").filter((act) => act.program.startsWith("nix-"));
    assert.deepEqual(
      nix.map((act) => [act.program, ...act.args]),
      [
        [
          "nix-store",
          "--realise",
          each.devenv,
          "--option",
          "substituters",
          "https://cache.nixos.org",
          "--option",
          "trusted-public-keys",
          cacheKey,
          "--option",
          "require-sigs",
          "true",
        ],
        ["nix-store", "--query", "--hash", each.devenv],
        ["nix-hash", "--type", "sha256", "--to-base16", devenvHash],
      ],
    );
    for (const act of nix) {
      assert.deepEqual(act.env, { PATH: `${nixBin}:/usr/bin:/bin`, HOME: `${run}/nix/home` });
    }
  }
});

test("a store path that Nix refuses is refused naming the path and Nix's words", async () => {
  const system = runner();
  const words = `error: cannot add path '${x64.devenv}' because it lacks a signature by a trusted key`;
  system.programs.set("nix-store", () => ({ code: 1, stdout: "", stderr: `${words}\n` }));
  assert.equal(
    refusal(await install(system, x64, [setups.devenv])),
    `nix-store --realise ${x64.devenv} exited 1: ${words}`,
  );
  jobUnchanged(system);
});

test("a store path whose NAR's digest differs is refused naming the path and both digests, and no devenv runs", async () => {
  const system = runner();
  const other = "b".repeat(64);
  system.programs.set("nix-hash", () => ({ code: 0, stdout: `${other}\n`, stderr: "" }));
  assert.equal(
    refusal(await install(system, x64, [setups.devenv])),
    `the NAR of ${x64.devenv}, devenv 2.4.0, has the SHA-256 ${other}, and sluice job setup names ${devenvDigest}, so nothing of it runs`,
  );
  assert.equal(ran(system).at(-1), "nix-hash");
  jobUnchanged(system);
});

// A chain.

test("devenv and then proto installs Nix and devenv, and takes devenv's proto into the run's proto home", async () => {
  const system = runner();
  const path = [...protoFolders, `${x64.devenv}/bin`, nixBin];
  assert.deepEqual(await install(system, x64, [setups.devenv, setups.protoOfDevenv]), {
    ok: true,
    value: { path, protoHome: `${run}/proto` },
  });
  assert.deepEqual(requested(system), [nixUrl(x64.nix)]);
  assert.deepEqual(ran(system), [
    "test",
    "tar",
    `${run}/nix/release/install`,
    "nix-store",
    "nix-store",
    "nix-hash",
  ]);
  assert.match(system.text("/r/env") ?? "", /^PROTO_HOME<<(.+)\n\/t\/run\/proto\n\1\n$/);
  // The runner puts each line before the ones written earlier.
  assert.equal(system.text("/r/path"), `${path.toReversed().join("\n")}\n`);
});

test("nix and then proto puts proto's folders before Nix's, and extracts proto with Nix's on PATH", async () => {
  const system = runner();
  const path = [...protoFolders, nixBin];
  assert.deepEqual(await install(system, x64, [setups.nix, setups.proto]), {
    ok: true,
    value: { path, protoHome: `${run}/proto` },
  });
  assert.deepEqual(requested(system), [nixUrl(x64.nix), protoUrl(x64.proto)]);
  assert.equal(system.actsOf("run").at(-1)?.program, "tar");
  assert.equal(system.actsOf("run").at(-1)?.env.PATH, `${nixBin}:/usr/bin:/bin`);
  assert.equal(system.text("/r/path"), `${path.toReversed().join("\n")}\n`);
});

test("a second setup that fails its check leaves both of the runner's files as they were", async () => {
  const system = runner();
  system.serve("GET", protoUrl(x64.proto), { status: 200, bytes: replaced });
  assert.match(
    refusal(await install(system, x64, [setups.nix, setups.proto])),
    /^proto_cli-x86_64-unknown-linux-gnu\.tar\.xz of proto 0\.64\.2/,
  );
  assert.ok(ran(system).includes(`${run}/nix/release/install`));
  jobUnchanged(system);
});

test("a pool that names no setup downloads and writes nothing, and says so", async () => {
  const system = runner();
  assert.deepEqual(await install(system, x64, []), { ok: true, value: { path: [] } });
  assert.deepEqual(system.acts, []);
  assert.deepEqual(system.printed, [
    "sluice job setup names no setup, so sluice-action installs none, and the checks run in the job's own environment",
  ]);
});
