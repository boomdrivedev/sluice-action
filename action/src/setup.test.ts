import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { sha256 } from "./install.ts";
import { machineFor, machines } from "./machine.ts";
import { checkSetups, installSetups } from "./setup.ts";
import { readSetups, type SetupPins, setupsFile } from "./setups.ts";
import { FakeSystem } from "./system.fake.ts";

const archive = new TextEncoder().encode("proto's archive");
const env = { PATH: "/usr/bin:/bin" };
const proto = "https://github.com/moonrepo/proto/releases/download/v0.64.2";

function pins(digest: string): SetupPins {
  return {
    proto: {
      version: "0.64.2",
      assets: {
        "proto_cli-x86_64-unknown-linux-gnu.tar.xz": digest,
        "proto_cli-aarch64-unknown-linux-gnu.tar.xz": digest,
        "proto_cli-aarch64-apple-darwin.tar.xz": digest,
      },
    },
  };
}

function machine(system: string, arch: string) {
  const got = machineFor(system, arch);
  if (!got.ok) throw new Error(got.words);
  return got.value;
}

/** A runner whose run folder is /t/run, with its runner files, and whose tar answers 0. */
function runner(): FakeSystem {
  const system = new FakeSystem({
    PATH: "/usr/bin:/bin",
    GITHUB_ENV: "/r/env",
    GITHUB_PATH: "/r/path",
  });
  system.placeFolder("/t/run", 0o700);
  system.placeFolder("/r");
  system.programs.set("tar", () => ({ code: 0, stdout: "", stderr: "" }));
  return system;
}

test("a pool that names proto installs it on an X64 runner, then gives the job its home and folders", async () => {
  const system = runner();
  system.serve("GET", `${proto}/proto_cli-x86_64-unknown-linux-gnu.tar.xz`, {
    status: 200,
    bytes: archive,
  });
  const got = await installSetups(
    system,
    ["proto"],
    pins(sha256(archive)),
    machine("Linux", "X64"),
    "/t/run/proto",
    env,
  );
  assert.deepEqual(got, { ok: true, value: "/t/run/proto" });
  assert.deepEqual(system.actsOf("run"), [
    {
      kind: "run",
      program: "tar",
      args: [
        "-xJf",
        "/t/run/proto/proto_cli-x86_64-unknown-linux-gnu.tar.xz",
        "-C",
        "/t/run/proto/bin",
        "--strip-components=1",
        "proto_cli-x86_64-unknown-linux-gnu/proto",
        "proto_cli-x86_64-unknown-linux-gnu/proto-shim",
      ],
      env,
      cwd: undefined,
    },
  ]);
  assert.match(system.text("/r/env") ?? "", /^PROTO_HOME<<(.+)\n\/t\/run\/proto\n\1\n$/);
  assert.equal(system.text("/r/path"), "/t/run/proto/bin\n/t/run/proto/shims\n");
});

test("a macOS runner downloads proto's macOS archive of the pinned release", async () => {
  const system = runner();
  system.serve("GET", `${proto}/proto_cli-aarch64-apple-darwin.tar.xz`, {
    status: 200,
    bytes: archive,
  });
  const got = await installSetups(
    system,
    ["proto"],
    pins(sha256(archive)),
    machine("macOS", "ARM64"),
    "/t/run/proto",
    env,
  );
  assert.ok(got.ok);
  assert.deepEqual(
    system.actsOf("request").map((each) => each.url),
    [`${proto}/proto_cli-aarch64-apple-darwin.tar.xz`],
  );
});

test("a pool that names no setup installs proto from the pinned digest, says so, and gives the job its home and folders", async () => {
  const system = runner();
  system.serve("GET", `${proto}/proto_cli-x86_64-unknown-linux-gnu.tar.xz`, {
    status: 200,
    bytes: archive,
  });
  const got = await installSetups(
    system,
    [],
    pins(sha256(archive)),
    machine("Linux", "X64"),
    "/t/run/proto",
    env,
  );
  assert.deepEqual(got, { ok: true, value: "/t/run/proto" });
  assert.equal(
    system.printed[0],
    "sluice job setup names no setup, so sluice-action installs proto",
  );
  assert.deepEqual(
    system.actsOf("request").map((each) => each.url),
    [`${proto}/proto_cli-x86_64-unknown-linux-gnu.tar.xz`],
  );
  assert.deepEqual(
    system.actsOf("run").map((run) => [run.program, run.args[1]]),
    [["tar", "/t/run/proto/proto_cli-x86_64-unknown-linux-gnu.tar.xz"]],
  );
  assert.match(system.text("/r/env") ?? "", /^PROTO_HOME<<(.+)\n\/t\/run\/proto\n\1\n$/);
  assert.equal(system.text("/r/path"), "/t/run/proto/bin\n/t/run/proto/shims\n");
});

test("a pool that names no setup, whose proto archive's digest differs, is refused naming both, and nothing is extracted", async () => {
  const system = runner();
  const replaced = new TextEncoder().encode("another archive");
  system.serve("GET", `${proto}/proto_cli-x86_64-unknown-linux-gnu.tar.xz`, {
    status: 200,
    bytes: replaced,
  });
  const pinned = sha256(archive);
  const got = await installSetups(
    system,
    [],
    pins(pinned),
    machine("Linux", "X64"),
    "/t/run/proto",
    env,
  );
  assert.deepEqual(got, {
    ok: false,
    words: `proto_cli-x86_64-unknown-linux-gnu.tar.xz of proto 0.64.2 has the SHA-256 ${sha256(replaced)} as downloaded, and action/setups.json names ${pinned}, so no proto is extracted`,
  });
  assert.deepEqual(system.actsOf("run"), []);
  assert.deepEqual(system.actsOf("append"), []);
});

test("a pool that names devenv is refused, naming devenv and proto, before any download", async () => {
  const system = runner();
  const got = await installSetups(
    system,
    ["proto", "devenv"],
    pins(sha256(archive)),
    machine("Linux", "X64"),
    "/t/run/proto",
    env,
  );
  assert.deepEqual(got, {
    ok: false,
    words:
      'sluice job setup names the setup "devenv", which sluice-action does not know: it knows proto',
  });
  assert.deepEqual(system.acts, []);
  assert.deepEqual(checkSetups(["nix", "devenv"]), {
    ok: false,
    words:
      'sluice job setup names the setups "nix", "devenv", which sluice-action does not know: it knows proto',
  });
});

test("a proto archive whose digest differs is refused, naming both, and the runner's files are as they were", async () => {
  const system = runner();
  const replaced = new TextEncoder().encode("another archive");
  system.serve("GET", `${proto}/proto_cli-x86_64-unknown-linux-gnu.tar.xz`, {
    status: 200,
    bytes: replaced,
  });
  const pinned = sha256(archive);
  const got = await installSetups(
    system,
    ["proto"],
    pins(pinned),
    machine("Linux", "X64"),
    "/t/run/proto",
    env,
  );
  assert.deepEqual(got, {
    ok: false,
    words: `proto_cli-x86_64-unknown-linux-gnu.tar.xz of proto 0.64.2 has the SHA-256 ${sha256(replaced)} as downloaded, and action/setups.json names ${pinned}, so no proto is extracted`,
  });
  assert.deepEqual(system.actsOf("run"), []);
  assert.deepEqual(system.actsOf("append"), []);
  assert.equal(system.text("/r/env"), undefined);
  assert.equal(system.text("/r/path"), undefined);
});

// The tree's own pin, proto 0.64.2: each archive's SHA-256 as the
// release's sha256.sum names it, and as action:live-rust checks it against
// the bytes the release serves.
const pinned064 = {
  "proto_cli-x86_64-unknown-linux-gnu.tar.xz":
    "2148571ecd36f85fb76a671515dccd73d187cc628c487d987b27f645d964c8a2",
  "proto_cli-aarch64-unknown-linux-gnu.tar.xz":
    "9259e0b72944ab1780fcbe9149dc806865e85b857e83332d7e8442e0f5409aa1",
  "proto_cli-aarch64-apple-darwin.tar.xz":
    "5bbcae319320c61aecf4a3a2f448b30e86b239ba4bca256677262048846e1fab",
};

test("on each machine, the tree's pin downloads that machine's archive of proto 0.64.2, and refuses other bytes naming its digest before any extraction", async () => {
  const read = readSetups(readFileSync(setupsFile, "utf8"));
  assert.ok(read.ok);
  for (const each of machines) {
    const system = runner();
    const url = `${proto}/${each.proto}`;
    system.serve("GET", url, { status: 200, bytes: archive });
    const got = await installSetups(system, ["proto"], read.value, each, "/t/run/proto", env);
    assert.deepEqual(
      got,
      {
        ok: false,
        words: `${each.proto} of proto 0.64.2 has the SHA-256 ${sha256(archive)} as downloaded, and action/setups.json names ${pinned064[each.proto]}, so no proto is extracted`,
      },
      `${each.system} on ${each.arch}`,
    );
    assert.deepEqual(
      system.actsOf("request").map((request) => request.url),
      [url],
    );
    assert.deepEqual(system.actsOf("write"), []);
    assert.deepEqual(system.actsOf("run"), []);
    assert.deepEqual(system.actsOf("append"), []);
  }
});

test("a proto download that fails names the address and the answer, and writes nothing to the runner's files", async () => {
  const system = runner();
  const got = await installSetups(
    system,
    ["proto"],
    pins(sha256(archive)),
    machine("Linux", "ARM64"),
    "/t/run/proto",
    env,
  );
  assert.deepEqual(got, {
    ok: false,
    words: `the download of ${proto}/proto_cli-aarch64-unknown-linux-gnu.tar.xz failed: 404 Not Found`,
  });
  assert.deepEqual(system.actsOf("append"), []);
});

test("no proto command runs", async () => {
  const system = runner();
  system.serve("GET", `${proto}/proto_cli-x86_64-unknown-linux-gnu.tar.xz`, {
    status: 200,
    bytes: archive,
  });
  await installSetups(
    system,
    ["proto"],
    pins(sha256(archive)),
    machine("Linux", "X64"),
    "/t/run/proto",
    env,
  );
  assert.deepEqual(
    system.actsOf("run").map((run) => run.program),
    ["tar"],
  );
});
