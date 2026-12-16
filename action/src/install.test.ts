import assert from "node:assert/strict";
import { test } from "node:test";
import { installSluice, sha256, sluicePrograms } from "./install.ts";
import { machineFor } from "./machine.ts";
import type { Release } from "./release.ts";
import { FakeSystem } from "./system.fake.ts";

const archive = new TextEncoder().encode("sluice's archive");
const env = { PATH: "/usr/bin:/bin" };
const releases = "https://github.com/boomdrivedev/sluice/releases/download";

function machine(system: string, arch: string) {
  const got = machineFor(system, arch);
  if (!got.ok) throw new Error(got.words);
  return got.value;
}

function release(
  sluice: string,
  tag: string,
  version: string | undefined,
  digest: string,
): Release {
  return {
    sluice,
    tag,
    version,
    assets: {
      "sluice-x86_64-linux.tar.gz": digest,
      "sluice-aarch64-linux.tar.gz": digest,
      "sluice-aarch64-darwin.tar.gz": digest,
    },
  };
}

/** A runner whose run folder is /t/run, and whose tar answers 0. */
function runner(): FakeSystem {
  const system = new FakeSystem({ PATH: "/usr/bin:/bin" });
  system.placeFolder("/t/run", 0o700);
  system.programs.set("tar", () => ({ code: 0, stdout: "", stderr: "" }));
  return system;
}

test("a release on an X64 runner is downloaded from its tag, extracted, and names its version", async () => {
  const system = runner();
  const url = `${releases}/v0.135.0/sluice-x86_64-linux.tar.gz`;
  system.serve("GET", url, { status: 302, headers: { location: "https://objects.example/x" } });
  system.serve("GET", "https://objects.example/x", { status: 200, bytes: archive });
  const got = await installSluice(
    system,
    release("0.135.0", "v0.135.0", "0.135.0", sha256(archive)),
    machine("Linux", "X64"),
    "/t/run",
    env,
  );
  assert.deepEqual(got, { ok: true, value: "/t/run/bin/sluice" });
  assert.deepEqual(system.actsOf("run"), [
    {
      kind: "run",
      program: "tar",
      args: ["-xzf", "/t/run/sluice-x86_64-linux.tar.gz", "-C", "/t/run/bin", ...sluicePrograms],
      env,
      cwd: undefined,
    },
  ]);
  assert.equal(system.text("/t/run/bin/sluice.version"), "0.135.0\n");
  assert.deepEqual(system.actsOf("append"), []);
});

test("a fix build on an ARM64 Linux runner is downloaded from its own tag, and writes no version", async () => {
  const system = runner();
  const url = `${releases}/sluice-e181483/sluice-aarch64-linux.tar.gz`;
  system.serve("GET", url, { status: 200, bytes: archive });
  const got = await installSluice(
    system,
    release("sluice-e181483", "sluice-e181483", undefined, sha256(archive)),
    machine("Linux", "ARM64"),
    "/t/run",
    env,
  );
  assert.ok(got.ok);
  assert.deepEqual(
    system.actsOf("request").map((each) => each.url),
    [url],
  );
  assert.equal(system.text("/t/run/bin/sluice.version"), undefined);
});

test("a macOS runner takes the macOS archive", async () => {
  const system = runner();
  const url = `${releases}/v0.135.0/sluice-aarch64-darwin.tar.gz`;
  system.serve("GET", url, { status: 200, bytes: archive });
  const got = await installSluice(
    system,
    release("0.135.0", "v0.135.0", "0.135.0", sha256(archive)),
    machine("macOS", "ARM64"),
    "/t/run",
    env,
  );
  assert.ok(got.ok);
  assert.deepEqual(
    system.actsOf("request").map((each) => each.url),
    [url],
  );
});

test("an archive replaced after the pin is refused, naming both digests, and nothing is extracted", async () => {
  const system = runner();
  const replaced = new TextEncoder().encode("another archive");
  system.serve("GET", `${releases}/v0.135.0/sluice-x86_64-linux.tar.gz`, {
    status: 200,
    bytes: replaced,
  });
  const pinned = sha256(archive);
  const got = await installSluice(
    system,
    release("0.135.0", "v0.135.0", "0.135.0", pinned),
    machine("Linux", "X64"),
    "/t/run",
    env,
  );
  assert.deepEqual(got, {
    ok: false,
    words: `sluice-x86_64-linux.tar.gz of sluice 0.135.0 has the SHA-256 ${sha256(replaced)} as downloaded, and action/release.json names ${pinned}, so no sluice is extracted`,
  });
  assert.deepEqual(system.actsOf("run"), []);
  assert.deepEqual(system.actsOf("write"), []);
});

test("a pin whose release has no such archive fails naming the address and 404", async () => {
  const system = runner();
  const got = await installSluice(
    system,
    release("0.135.0", "v0.135.0", "0.135.0", sha256(archive)),
    machine("Linux", "X64"),
    "/t/run",
    env,
  );
  assert.deepEqual(got, {
    ok: false,
    words: `the download of ${releases}/v0.135.0/sluice-x86_64-linux.tar.gz failed: 404 Not Found`,
  });
  assert.deepEqual(system.actsOf("run"), []);
});

test("an archive tar cannot extract fails naming tar's exit and words", async () => {
  const system = runner();
  system.programs.set("tar", () => ({
    code: 2,
    stdout: "",
    stderr: "tar: sluice: Not found in archive\n",
  }));
  system.serve("GET", `${releases}/v0.135.0/sluice-x86_64-linux.tar.gz`, {
    status: 200,
    bytes: archive,
  });
  const got = await installSluice(
    system,
    release("0.135.0", "v0.135.0", "0.135.0", sha256(archive)),
    machine("Linux", "X64"),
    "/t/run",
    env,
  );
  assert.deepEqual(got, {
    ok: false,
    words:
      "tar's extraction of sluice-x86_64-linux.tar.gz exited 2: tar: sluice: Not found in archive",
  });
  assert.equal(system.text("/t/run/bin/sluice.version"), undefined);
});
